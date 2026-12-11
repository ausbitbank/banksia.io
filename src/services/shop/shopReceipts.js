// Self-contained receipts and exports for Hive Open Market orders.
//
// A receipt is a downloadable HTML file, and an export is CSV. Both use only
// public chain fields, need no server and never invent tax or invoice data.

function escapeHtml (value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function csvCell (value) {
  const text = String(value == null ? '' : value)
  return /[",\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
}

function formatDate (value) {
  const text = String(value || '').trim()
  if (!text) return ''
  const time = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : text + 'Z')
  if (!Number.isFinite(time)) return text
  try {
    return new Date(time).toISOString().replace('T', ' ').replace('.000Z', ' UTC')
  } catch {
    return text
  }
}

export function shopReceiptFileName (order = {}) {
  const id = String(order.txid || (order.block ? 'block-' + order.block : 'payment'))
    .slice(0, 20)
    .replace(/[^a-z0-9-]/gi, '')
  return 'banksia-shop-receipt-' + (id || 'payment') + '.html'
}

export function buildShopReceiptHtml ({
  account = '',
  counterparty = '',
  kind = 'purchase',
  amount = '',
  timestamp = '',
  txid = '',
  block = '',
  product = '',
  productRef = '',
  quantity = 1,
  memo = '',
  now = new Date()
} = {}) {
  const direction = kind === 'sale' ? 'Sale' : 'Purchase'
  const from = kind === 'sale' ? counterparty : account
  const to = kind === 'sale' ? account : counterparty
  const transaction = txid || (block ? 'block ' + block : '—')
  const rows = [
    ['Record', direction],
    ['Paid by', from ? '@' + from : '—'],
    ['Paid to', to ? '@' + to : '—'],
    ['Amount', amount || '—'],
    ['Date', formatDate(timestamp)],
    ['Transaction', transaction],
    ['Product', product || productRef || '—'],
    ['Quantity', String(quantity || 1)],
    ['Memo', memo || '—'],
    ['Receipt issued', formatDate(now)]
  ]
  return '<!doctype html>\n' +
    '<html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Banksia shop receipt</title>' +
    '<style>' +
    'body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;margin:0;background:#f6f5f9;color:#1d1a2b}' +
    '.wrap{max-width:42rem;margin:3rem auto;padding:0 1rem}' +
    '.card{background:#fff;border:1px solid #ddd9e8;border-radius:14px;padding:2rem;box-shadow:0 8px 30px rgba(20,16,40,.06)}' +
    'h1{margin:0 0 .25rem;font-size:1.4rem}p.kicker{margin:0 0 1.5rem;color:#6b6580;font-size:.8rem;letter-spacing:.08em;text-transform:uppercase}' +
    'table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:.55rem 0;border-bottom:1px solid #eeeaf5;font-size:.92rem;word-break:break-word}' +
    'th{width:32%;color:#6b6580;font-weight:500}' +
    '.foot{margin-top:1.5rem;color:#6b6580;font-size:.78rem;line-height:1.5}' +
    '@media print{body{background:#fff}.wrap{margin:0}.card{border:0;box-shadow:none}}' +
    '</style></head><body><div class="wrap"><div class="card">' +
    '<h1>Banksia shop receipt</h1>' +
    '<p class="kicker">Direct Hive HBD/HIVE payment</p>' +
    '<table><tbody>' +
    rows.map(([label, value]) => '<tr><th>' + escapeHtml(label) + '</th><td>' + escapeHtml(value) + '</td></tr>').join('') +
    '</tbody></table>' +
    '<p class="foot">This receipt records a direct Hive transfer on the Hive blockchain. ' +
    'Banksia takes no fee and never holds the funds. Hive payments are final; refunds ' +
    'are handled by the seller.</p>' +
    '</div></div></body></html>'
}

export function ordersToCsv (orders) {
  const list = Array.isArray(orders) ? orders : []
  const header = [
    'record', 'date', 'product', 'product_ref', 'quantity', 'amount',
    'currency', 'counterparty', 'transaction', 'memo'
  ]
  const rows = list.map(order => {
    const kind = order.kind || (order.direction === 'in' ? 'sale' : 'purchase')
    return [
      kind,
      formatDate(order.timestamp),
      order.title || '',
      order.productRef || (order.author && order.permlink ? order.author + '/' + order.permlink : ''),
      order.quantity || 1,
      order.amount || '',
      order.currency || '',
      order.counterparty || '',
      order.txid || (order.block ? 'block:' + order.block : ''),
      order.memo || ''
    ].map(csvCell).join(',')
  })
  return [header.join(',')].concat(rows).join('\n') + '\n'
}

export function ordersExportFileName (account = '', kind = 'orders', now = new Date()) {
  const who = String(account || 'account').replace(/[^a-z0-9._-]/gi, '').toLowerCase() || 'account'
  const day = now.toISOString().slice(0, 10)
  return 'banksia-shop-' + kind + '-' + who + '-' + day + '.csv'
}
