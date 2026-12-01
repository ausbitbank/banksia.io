// Self-contained membership receipts.
//
// A receipt is a downloadable HTML file with inline styles. It needs no server,
// no PDF dependency and no email address; the reader can open it and print to
// PDF from any browser. Only public payment fields are included.

function escapeHtml (value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatDate (value) {
  const time = Date.parse(String(value || ''))
  if (!Number.isFinite(time)) return String(value || '')
  try {
    return new Date(time).toISOString().replace('T', ' ').replace('.000Z', ' UTC')
  } catch {
    return String(value || '')
  }
}

export function receiptFileName (payment = {}) {
  const tx = String(payment.txid || payment.block || 'payment').slice(0, 16)
  return 'banksia-receipt-' + tx.replace(/[^a-z0-9-]/gi, '') + '.html'
}

export function buildVaultReceiptHtml ({
  account = '',
  creator = '',
  amount = '',
  timestamp = '',
  txid = '',
  block = '',
  product = '',
  now = new Date()
} = {}) {
  const transaction = txid || (block ? 'block ' + block : '—')
  const rows = [
    ['Paid by', account ? '@' + account : '—'],
    ['Paid to', creator ? '@' + creator : '—'],
    ['Amount', amount || '—'],
    ['Date', formatDate(timestamp)],
    ['Transaction', transaction],
    ['Membership', product || '—'],
    ['Receipt issued', formatDate(now)]
  ]
  return '<!doctype html>\n' +
    '<html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Banksia Vault receipt</title>' +
    '<style>' +
    'body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;margin:0;background:#f6f5f9;color:#1d1a2b}' +
    '.wrap{max-width:42rem;margin:3rem auto;padding:0 1rem}' +
    '.card{background:#fff;border:1px solid #ddd9e8;border-radius:14px;padding:2rem;box-shadow:0 8px 30px rgba(20,16,40,.06)}' +
    'h1{margin:0 0 .25rem;font-size:1.4rem}p.kicker{margin:0 0 1.5rem;color:#6b6580;font-size:.8rem;letter-spacing:.08em;text-transform:uppercase}' +
    'table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:.55rem 0;border-bottom:1px solid #eeeaf5;font-size:.92rem}' +
    'th{width:38%;color:#6b6580;font-weight:500}' +
    '.foot{margin-top:1.5rem;color:#6b6580;font-size:.78rem;line-height:1.5}' +
    '@media print{body{background:#fff}.wrap{margin:0}.card{border:0;box-shadow:none}}' +
    '</style></head><body><div class="wrap"><div class="card">' +
    '<h1>Banksia Vault receipt</h1>' +
    '<p class="kicker">Direct Hive HBD payment</p>' +
    '<table><tbody>' +
    rows.map(([label, value]) => '<tr><th>' + escapeHtml(label) + '</th><td>' + escapeHtml(value) + '</td></tr>').join('') +
    '</tbody></table>' +
    '<p class="foot">This receipt records a direct HBD transfer on the Hive blockchain. ' +
    'Banksia takes no fee and never holds the funds. Hive payments are final; refunds ' +
    'are handled by the creator.</p>' +
    '</div></div></body></html>'
}
