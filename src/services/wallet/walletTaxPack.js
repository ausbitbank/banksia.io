// Year-end tax-pack CSV helpers for full public Hive account history.
//
// The normal wallet export only covers the loaded activity rows and keeps the
// shape used by the UI button. A tax pack is different: it walks the account's
// public history, keeps unsupported operations visible instead of dropping
// them, labels income and exchange events, and adds fiat columns only when a
// real public price is available.

import {
  isV4vappTransfer,
  parseV4vappMemo
} from '../lightning'
import { parseKeepsatsCustomJson } from '../keepsats'
import {
  toNumber,
  vestToHive,
  walletTransaction,
  walletTransactionDirection,
  walletTransactionOperation
} from './wallet'
import {
  WALLET_CSV_COLUMNS,
  normalizeWalletExportRow
} from './walletExport'
import { collectAccountHistory } from '../account/accountHistory'
import { csvCell } from '../../utils/csv'

const LIGHTNING_ADDRESS_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i
const TAX_YEAR_RE = /^\d{4}$/

export const TAX_PACK_COLUMNS = [
  ...WALLET_CSV_COLUMNS,
  'tax_year',
  'category',
  'tax_treatment',
  'fiat_currency',
  'fiat_price_usd',
  'fiat_value_usd',
  'valuation_note'
]

export const TAX_PACK_SUMMARY_COLUMNS = ['summary_metric', 'value', 'usd_value']

const TREATMENTS = ['income', 'exchange', 'expense', 'internal', 'reference', 'unsupported']

function escapeCell (value) {
  return csvCell(value, { quote: false })
}

function formatNumber (value, digits = 8) {
  const number = Number(value)
  if (!Number.isFinite(number)) return ''
  const rounded = Number(number.toFixed(digits))
  return Object.is(rounded, -0) ? '0' : String(rounded)
}

function normalizeYear (value) {
  if (value === null || value === undefined || value === '') return ''
  const text = String(value).trim()
  return TAX_YEAR_RE.test(text) ? text : ''
}

function taxYearFor (timestamp) {
  const text = String(timestamp || '')
  const match = /^(\d{4})-/.exec(text)
  if (match) return match[1]
  const ms = Date.parse(text)
  return Number.isFinite(ms) ? String(new Date(ms).getUTCFullYear()) : ''
}

function splitAmount (value) {
  const text = value === null || value === undefined ? '' : String(value).trim()
  if (!text) return { amount: '', asset: '' }
  const parts = text.split(/\s+/)
  const amount = parts[0].replace(/,/g, '')
  return {
    amount: formatNumber(toNumber(amount)),
    asset: (parts[1] || '').toUpperCase()
  }
}

function priceForAsset (asset, options) {
  const hivePrice = toNumber(options.hivePriceUsd)
  const hbdPrice = toNumber(options.hbdPriceUsd)
  if (asset === 'HIVE' && hivePrice > 0) return { price: hivePrice, label: 'HIVE' }
  if (asset === 'HBD' && hbdPrice > 0) return { price: hbdPrice, label: 'HBD' }
  if (asset === 'HP' && hivePrice > 0) return { price: hivePrice, label: 'HIVE' }
  return null
}

function valuationNote (asset, priceInfo, options) {
  if (!asset) return ''
  if (asset === 'sats') return 'No BTC price supplied; sats fiat value left blank.'
  if (asset === 'VESTS') return 'No VESTS conversion available; fiat value left blank.'
  if (!priceInfo) {
    if (asset === 'HIVE' || asset === 'HBD' || asset === 'HP') {
      return 'No public ' + (asset === 'HP' ? 'HIVE' : asset) + ' price available; fiat value left blank.'
    }
    return 'No public price available for ' + asset + '; fiat value left blank.'
  }
  const source = options.priceSource ? ' (' + options.priceSource + ')' : ''
  const base = asset === 'HP'
    ? 'HP valued at current public HIVE price'
    : 'Valued at current public ' + asset + ' price'
  return base + source + ' at export; not historical spot.'
}

function makeRow (entry, username, fields = {}) {
  const tx = walletTransaction(entry)
  const timestamp = tx?.timestamp || ''
  return {
    timestamp,
    rail: 'hive',
    direction: walletTransactionDirection(entry, username),
    asset: '',
    amount: '',
    sats: '',
    fee_sats: '',
    hive_equivalent: '',
    counterparty: '',
    invoice_hash: '',
    parent_id: '',
    txid: tx?.trx_id || '',
    status: '',
    tax_year: taxYearFor(timestamp),
    category: 'unsupported',
    tax_treatment: 'unsupported',
    fiat_currency: '',
    fiat_price_usd: '',
    fiat_value_usd: '',
    valuation_note: '',
    ...fields
  }
}

function applyValuation (row, options, note = '') {
  const priceInfo = priceForAsset(row.asset, options)
  const notes = []
  if (note) notes.push(note)
  if (row.asset || row.amount) {
    notes.push(valuationNote(row.asset, priceInfo, options))
  }
  return {
    ...row,
    fiat_currency: priceInfo ? 'USD' : '',
    fiat_price_usd: priceInfo ? formatNumber(priceInfo.price) : '',
    fiat_value_usd: priceInfo ? formatNumber(toNumber(row.amount) * priceInfo.price) : '',
    valuation_note: notes.filter(Boolean).join(' ')
  }
}

function taxRow (entry, username, options, fields = {}) {
  const { note = '', ...rowFields } = fields
  return applyValuation(makeRow(entry, username, rowFields), options, note)
}

function unsupportedRow (entry, username, options, reason = '') {
  const [type, data = {}] = walletTransactionOperation(entry)
  const label = type === 'custom_json' && data.id
    ? 'custom_json (' + data.id + ')'
    : type
  const suffix = reason ? ' — ' + reason : ''
  return taxRow(entry, username, options, {
    category: 'unsupported',
    tax_treatment: 'unsupported',
    status: 'unsupported operation',
    note: 'Unsupported operation: ' + label + suffix + '. Included so it is not silently dropped; review manually.'
  })
}

function vestRow (entry, username, options, rawVests, fields = {}) {
  const parsed = splitAmount(rawVests)
  if (!parsed.amount || toNumber(parsed.amount) === 0) return null
  const vests = toNumber(parsed.amount)
  const globalProps = options.globalProps
  if (globalProps && !globalProps.empty) {
    const hive = vestToHive(vests, globalProps)
    return taxRow(entry, username, options, {
      ...fields,
      asset: 'HP',
      amount: formatNumber(hive),
      note: [fields.note, 'VESTS converted to HP using current global properties.'].filter(Boolean).join(' ')
    })
  }
  return taxRow(entry, username, options, {
    ...fields,
    asset: 'VESTS',
    amount: formatNumber(vests),
    note: [fields.note, 'VESTS left unconverted; no global properties supplied.'].filter(Boolean).join(' ')
  })
}

function transferTaxRow (entry, username, normalized, options) {
  const [, data = {}] = walletTransactionOperation(entry)
  const parsed = isV4vappTransfer(data) ? parseV4vappMemo(data.memo) : null
  const direction = normalized.direction
  let category = 'transfer'
  let treatment = direction === 'in' ? 'income' : direction === 'out' ? 'expense' : 'review'
  let note = direction === 'in'
    ? 'Incoming transfer: confirm whether income or a transfer between your own accounts.'
    : direction === 'out'
      ? 'Outgoing transfer/disposal: confirm cost basis and purpose.'
      : 'Transfer with no matching account side; review manually.'

  if (parsed?.kind === 'deposit' || parsed?.kind === 'received') {
    category = 'exchange'
    treatment = 'exchange'
    note = parsed.kind === 'deposit'
      ? 'HIVE/HBD converted to keepsats/sats via v4vapp.'
      : 'Sats converted to HIVE/HBD via v4vapp.'
  } else if (normalized.rail === 'lightning') {
    category = 'lightning'
    treatment = direction === 'in' ? 'income' : direction === 'out' ? 'expense' : 'review'
    note = direction === 'in'
      ? 'Lightning/keepsats received; confirm income treatment.'
      : 'Lightning payment via v4vapp; confirm disposal treatment.'
  } else if (normalized.rail === 'keepsats') {
    category = 'exchange'
    treatment = 'exchange'
    note = 'Transfer to v4vapp for keepsats.'
  }

  if (data.from && data.to && data.from === data.to) {
    category = 'transfer'
    treatment = 'internal'
    note = 'Self-transfer; not a disposal.'
  }

  let hiveEquivalent = normalized.hive_equivalent || ''
  if (parsed?.amount !== null && parsed?.amount !== undefined && parsed?.asset) {
    hiveEquivalent = formatNumber(parsed.amount) + ' ' + parsed.asset
  }

  return taxRow(entry, username, options, {
    ...normalized,
    amount: normalized.amount === '' ? '' : formatNumber(toNumber(normalized.amount)),
    hive_equivalent: hiveEquivalent,
    category,
    tax_treatment: treatment,
    note
  })
}

function keepsatsTaxRow (entry, username, normalized, options) {
  const [, data = {}] = walletTransactionOperation(entry)
  const parsed = parseKeepsatsCustomJson(data)
  if (!parsed) return unsupportedRow(entry, username, options, 'unrecognised keepsats payload')
  const direction = normalized.direction
  let category = 'keepsats'
  let treatment = direction === 'in' ? 'income' : direction === 'out' ? 'expense' : 'review'
  let note = 'Keepsats instruction; pair with the settlement row to avoid double counting.'
  if (parsed.notification) {
    treatment = 'reference'
    note = 'v4vapp notification mirrors a keepsats settlement; do not count separately from the matching instruction or transfer.'
  } else {
    const memo = String(parsed.memo || '')
    if (/^#(HIVE|HBD)\b/i.test(memo)) {
      category = 'exchange'
      treatment = 'exchange'
      note = 'Keepsats converted to ' + memo.slice(1, 5).toUpperCase() + '; pair with the settlement row.'
    } else if (/^lnbc[0-9a-z]+$/i.test(memo) || LIGHTNING_ADDRESS_RE.test(memo)) {
      category = 'lightning'
      treatment = direction === 'in' ? 'income' : 'expense'
      note = 'Keepsats Lightning payment instruction; pair with the settlement row.'
    }
  }
  return taxRow(entry, username, options, {
    ...normalized,
    amount: normalized.amount === '' ? '' : formatNumber(toNumber(normalized.amount)),
    category,
    tax_treatment: treatment,
    note
  })
}

function rewardRows (entry, username, options) {
  const [type, data = {}] = walletTransactionOperation(entry)
  const rows = []
  const counterparty = data.author || data.comment_author || data.account || data.owner || ''
  const pushAmount = (rawAmount, fallbackAsset, note) => {
    const parsed = splitAmount(rawAmount)
    if (!parsed.amount || toNumber(parsed.amount) === 0) return
    rows.push(taxRow(entry, username, options, {
      asset: parsed.asset || fallbackAsset,
      amount: parsed.amount,
      category: 'income',
      tax_treatment: 'income',
      status: type.replace(/_/g, ' '),
      counterparty,
      note
    }))
  }
  const pushVests = (rawVests, note) => {
    const row = vestRow(entry, username, options, rawVests, {
      category: 'income',
      tax_treatment: 'income',
      status: type.replace(/_/g, ' '),
      counterparty,
      note
    })
    if (row) rows.push(row)
  }

  switch (type) {
    case 'claim_reward_balance':
      pushAmount(data.reward_hive, 'HIVE', 'Reward balance claim; income when received.')
      pushAmount(data.reward_hbd, 'HBD', 'Reward balance claim; income when received.')
      pushVests(data.reward_vests, 'Reward balance claim; income when received.')
      break
    case 'author_reward':
      pushAmount(data.hive_payout, 'HIVE', 'Author reward; income when received.')
      pushAmount(data.hbd_payout, 'HBD', 'Author reward; income when received.')
      pushVests(data.vesting_payout, 'Author reward; income when received.')
      break
    case 'comment_benefactor_reward':
      pushAmount(data.hive_payout, 'HIVE', 'Benefactor reward; income when received.')
      pushAmount(data.hbd_payout, 'HBD', 'Benefactor reward; income when received.')
      pushVests(data.vesting_payout, 'Benefactor reward; income when received.')
      break
    case 'curation_reward':
      pushVests(data.reward, 'Curation reward; income when received.')
      break
    case 'liquidity_reward':
      pushAmount(data.payout, 'HIVE', 'Liquidity reward; income when received.')
      break
    case 'interest':
      pushAmount(data.interest, 'HBD', 'HBD savings interest; income when received.')
      break
    default:
      break
  }
  return rows.length ? rows : [unsupportedRow(entry, username, options, 'no positive reward amounts')]
}

function savingsRows (entry, username, options) {
  const [type, data = {}] = walletTransactionOperation(entry)
  const fields = {
    category: 'savings',
    tax_treatment: 'internal',
    status: type.replace(/_/g, ' '),
    note: 'Savings move between liquid and savings balances for the same account; not a disposal.'
  }
  if (type === 'cancel_transfer_from_savings') {
    return [taxRow(entry, username, options, {
      ...fields,
      status: 'savings withdrawal cancelled',
      note: 'Savings withdrawal cancelled; no funds moved.'
    })]
  }
  const parsed = splitAmount(data.amount)
  if (!parsed.amount || toNumber(parsed.amount) === 0) {
    return [unsupportedRow(entry, username, options, 'savings operation with no amount')]
  }
  return [taxRow(entry, username, options, {
    ...fields,
    asset: parsed.asset,
    amount: parsed.amount,
    counterparty: data.to !== username ? data.to : data.from !== username ? data.from : ''
  })]
}

function conversionRows (entry, username, options) {
  const [type, data = {}] = walletTransactionOperation(entry)
  const fields = {
    category: 'exchange',
    tax_treatment: 'exchange',
    status: type.replace(/_/g, ' '),
    counterparty: data.owner || ''
  }
  if (type === 'convert' || type === 'collateralized_convert') {
    const parsed = splitAmount(data.amount)
    if (!parsed.amount || toNumber(parsed.amount) === 0) {
      return [unsupportedRow(entry, username, options, 'conversion request with no amount')]
    }
    return [taxRow(entry, username, options, {
      ...fields,
      asset: parsed.asset,
      amount: parsed.amount,
      note: 'Conversion request; pair with the fill operation.'
    })]
  }
  const rows = []
  const amountIn = splitAmount(data.amount_in)
  const amountOut = splitAmount(data.amount_out)
  if (amountIn.amount && toNumber(amountIn.amount) !== 0) {
    rows.push(taxRow(entry, username, options, {
      ...fields,
      asset: amountIn.asset,
      amount: amountIn.amount,
      direction: 'out',
      status: 'conversion fill',
      note: 'Conversion fill disposal leg; pair with the acquisition leg.'
    }))
  }
  if (amountOut.amount && toNumber(amountOut.amount) !== 0) {
    rows.push(taxRow(entry, username, options, {
      ...fields,
      asset: amountOut.asset,
      amount: amountOut.amount,
      direction: 'in',
      status: 'conversion fill',
      note: 'Conversion fill acquisition leg; pair with the disposal leg.'
    }))
  }
  return rows.length ? rows : [unsupportedRow(entry, username, options, 'conversion fill with no amounts')]
}

function marketRows (entry, username, options) {
  const [, data = {}] = walletTransactionOperation(entry)
  const fields = {
    category: 'exchange',
    tax_treatment: 'exchange',
    status: 'order fill',
    counterparty: data.open_owner !== username ? data.open_owner : data.current_owner
  }
  const open = splitAmount(data.open_pays)
  const current = splitAmount(data.current_pays)
  const openOwnerIsUser = data.open_owner === username
  const currentOwnerIsUser = data.current_owner === username
  const outgoing = openOwnerIsUser ? open : currentOwnerIsUser ? current : open
  const incoming = openOwnerIsUser ? current : currentOwnerIsUser ? open : current
  const rows = []
  if (outgoing.amount && toNumber(outgoing.amount) !== 0) {
    rows.push(taxRow(entry, username, options, {
      ...fields,
      asset: outgoing.asset,
      amount: outgoing.amount,
      direction: 'out',
      note: 'Market order disposal leg; pair with the acquisition leg.'
    }))
  }
  if (incoming.amount && toNumber(incoming.amount) !== 0) {
    rows.push(taxRow(entry, username, options, {
      ...fields,
      asset: incoming.asset,
      amount: incoming.amount,
      direction: 'in',
      note: 'Market order acquisition leg; pair with the disposal leg.'
    }))
  }
  return rows.length ? rows : [unsupportedRow(entry, username, options, 'order fill with no amounts')]
}

function taxRowsForEntry (entry, username, options) {
  const [type, data = {}] = walletTransactionOperation(entry)
  const normalized = normalizeWalletExportRow(entry, username)
  if (type === 'transfer' && normalized) {
    return [transferTaxRow(entry, username, normalized.row, options)]
  }
  if (type === 'custom_json' && normalized) {
    return [keepsatsTaxRow(entry, username, normalized.row, options)]
  }
  if (type === 'custom_json') {
    return [unsupportedRow(entry, username, options)]
  }

  switch (type) {
    case 'claim_reward_balance':
    case 'author_reward':
    case 'comment_benefactor_reward':
    case 'curation_reward':
    case 'liquidity_reward':
    case 'interest':
      return rewardRows(entry, username, options)
    case 'transfer_to_vesting': {
      const parsed = splitAmount(data.amount)
      if (!parsed.amount || toNumber(parsed.amount) === 0) {
        return [unsupportedRow(entry, username, options, 'power up with no amount')]
      }
      const fromOther = data.from && data.from !== username
      return [taxRow(entry, username, options, {
        asset: parsed.asset,
        amount: parsed.amount,
        category: 'staking',
        tax_treatment: fromOther ? 'income' : 'internal',
        status: 'power up',
        counterparty: fromOther ? data.from : '',
        note: fromOther
          ? 'HIVE powered up for this account by another account; confirm income treatment.'
          : 'Power up moves HIVE to HP; internal conversion, not a disposal.'
      })]
    }
    case 'withdraw_vesting': {
      const parsed = splitAmount(data.vesting_shares)
      if (!parsed.amount || toNumber(parsed.amount) === 0) {
        return [taxRow(entry, username, options, {
          asset: 'HP',
          amount: '0',
          category: 'unstaking',
          tax_treatment: 'internal',
          status: 'power down cancelled',
          note: 'Power down cancelled; no funds moved.'
        })]
      }
      const row = vestRow(entry, username, options, data.vesting_shares, {
        category: 'unstaking',
        tax_treatment: 'internal',
        status: 'power down started',
        note: 'Power down moves HP to liquid HIVE over time; internal conversion, not a disposal.'
      })
      return [row || unsupportedRow(entry, username, options, 'power down with no amount')]
    }
    case 'fill_vesting_withdraw': {
      const parsed = splitAmount(data.deposited)
      if (!parsed.amount || toNumber(parsed.amount) === 0) {
        return [unsupportedRow(entry, username, options, 'power down payment with no amount')]
      }
      return [taxRow(entry, username, options, {
        asset: parsed.asset,
        amount: parsed.amount,
        category: 'unstaking',
        tax_treatment: 'internal',
        status: 'power down payment',
        note: 'Power down installment; internal conversion, not a disposal.'
      })]
    }
    case 'transfer_to_savings':
    case 'transfer_from_savings':
    case 'fill_transfer_from_savings':
    case 'cancel_transfer_from_savings':
      return savingsRows(entry, username, options)
    case 'convert':
    case 'collateralized_convert':
    case 'fill_convert_request':
    case 'fill_collateralized_convert_request':
      return conversionRows(entry, username, options)
    case 'fill_order':
      return marketRows(entry, username, options)
    case 'recurrent_transfer':
    case 'fill_recurrent_transfer': {
      const parsed = splitAmount(data.amount)
      const direction = walletTransactionDirection(entry, username)
      if (!parsed.amount || toNumber(parsed.amount) === 0) {
        return [taxRow(entry, username, options, {
          asset: parsed.asset,
          amount: parsed.amount || '0',
          category: 'transfer',
          tax_treatment: 'internal',
          status: 'recurring payment cancelled',
          counterparty: direction === 'in' ? data.from : data.to,
          note: 'Recurring payment cancelled; no transfer.'
        })]
      }
      return [taxRow(entry, username, options, {
        asset: parsed.asset,
        amount: parsed.amount,
        category: 'transfer',
        tax_treatment: direction === 'in' ? 'income' : direction === 'out' ? 'expense' : 'review',
        status: 'recurring payment',
        counterparty: direction === 'in' ? data.from : data.to,
        note: 'Recurring transfer; review like a normal transfer.'
      })]
    }
    case 'failed_recurrent_transfer':
      return [taxRow(entry, username, options, {
        category: 'transfer',
        tax_treatment: 'internal',
        status: 'failed recurring payment',
        counterparty: data.to || '',
        note: 'Failed recurring payment; no funds moved.'
      })]
    default:
      return [unsupportedRow(entry, username, options)]
  }
}

export function buildTaxPackRows (entries = [], { username = '', year = null, ...options } = {}) {
  const requestedYear = normalizeYear(year)
  const rows = []
  for (const entry of Array.isArray(entries) ? entries : []) {
    for (const row of taxRowsForEntry(entry, username, options)) {
      if (requestedYear && row.tax_year !== requestedYear) continue
      rows.push(row)
    }
  }
  rows.sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)))
  return rows
}

function hasFiatValue (row) {
  return row.fiat_value_usd !== '' &&
    row.fiat_value_usd !== null &&
    row.fiat_value_usd !== undefined &&
    Number.isFinite(Number(row.fiat_value_usd))
}

function summarizeGroup (rows) {
  const valued = rows.filter(hasFiatValue)
  const usd = valued.reduce((sum, row) => sum + Number(row.fiat_value_usd), 0)
  return {
    count: rows.length,
    valuedCount: valued.length,
    unvaluedCount: rows.length - valued.length,
    usd: valued.length ? Number(usd.toFixed(2)) : null
  }
}

export function summarizeTaxPack (rows = [], { year = null, truncated = false, pages = 0, scanned = 0 } = {}) {
  const list = Array.isArray(rows) ? rows : []
  const treatments = {}
  for (const treatment of TREATMENTS) {
    treatments[treatment] = summarizeGroup(list.filter(row => row.tax_treatment === treatment))
  }
  const categories = {}
  for (const row of list) {
    const key = row.category || 'unsupported'
    if (!categories[key]) categories[key] = []
    categories[key].push(row)
  }
  const categorySummary = {}
  for (const [key, group] of Object.entries(categories)) {
    categorySummary[key] = summarizeGroup(group)
  }
  return {
    year: normalizeYear(year),
    rowCount: list.length,
    supportedCount: list.length - treatments.unsupported.count,
    unsupportedCount: treatments.unsupported.count,
    income: treatments.income,
    exchange: treatments.exchange,
    expense: treatments.expense,
    internal: treatments.internal,
    reference: treatments.reference,
    unsupported: treatments.unsupported,
    categories: categorySummary,
    complete: !truncated,
    truncated: Boolean(truncated),
    pages: Number(pages) || 0,
    scanned: Number(scanned) || 0
  }
}

function summaryRows (summary) {
  const rows = [
    ['year', summary.year, ''],
    ['activity_rows', summary.rowCount, ''],
    ['supported_rows', summary.supportedCount, ''],
    ['unsupported_rows', summary.unsupportedCount, '']
  ]
  for (const treatment of ['income', 'exchange', 'expense', 'internal', 'reference']) {
    const group = summary[treatment]
    rows.push([
      treatment + '_rows',
      group.count,
      group.usd === null ? '' : formatNumber(group.usd)
    ])
  }
  for (const category of Object.keys(summary.categories).sort()) {
    const group = summary.categories[category]
    rows.push([
      'category_' + category + '_rows',
      group.count,
      group.usd === null ? '' : formatNumber(group.usd)
    ])
  }
  rows.push(['history_complete', summary.complete ? 'yes' : 'no', ''])
  rows.push(['history_pages', summary.pages, ''])
  rows.push(['history_scanned', summary.scanned, ''])
  rows.push([
    'valuation_note',
    'Fiat values use current public prices at export where available; blank means no price was available. Current prices are not historical spot prices.',
    ''
  ])
  return rows
}

export function buildTaxPack (entries = [], options = {}) {
  const rows = buildTaxPackRows(entries, options)
  const summary = summarizeTaxPack(rows, options)
  const lines = [TAX_PACK_COLUMNS.join(',')]
  for (const row of rows) {
    lines.push(TAX_PACK_COLUMNS.map(column => escapeCell(row[column])).join(','))
  }
  lines.push('')
  lines.push(TAX_PACK_SUMMARY_COLUMNS.join(','))
  for (const row of summaryRows(summary)) {
    lines.push(row.map(escapeCell).join(','))
  }
  return { csv: lines.join('\n'), rows, summary }
}

export function buildTaxPackCsv (entries = [], options = {}) {
  return buildTaxPack(entries, options).csv
}

export function taxPackCsvName (username, year, date = new Date()) {
  const safeYear = normalizeYear(year) || String(date.getFullYear())
  return 'hive-tax-pack-' + String(username || 'account') + '-' + safeYear + '.csv'
}

export function taxYearStart (year) {
  const normalized = normalizeYear(year)
  return normalized ? Date.UTC(Number(normalized), 0, 1) : 0
}

/**
 * Walk public history backwards until the start of `year`.
 *
 * Rows newer than the selected year are returned too (the page walk starts at
 * the newest operation); `buildTaxPackRows` filters them by UTC tax year.
 */
export async function collectTaxYearHistory ({
  account,
  year,
  fetchPage,
  pages = 500,
  limit = 1000,
  force = true
} = {}) {
  const normalized = normalizeYear(year)
  if (!normalized) {
    return { rows: [], pages: 0, scanned: 0, complete: true, truncated: false, oldestIndex: null, newestIndex: null }
  }
  return collectAccountHistory({
    account,
    fetchPage,
    pages,
    limit,
    since: taxYearStart(normalized),
    force
  })
}
