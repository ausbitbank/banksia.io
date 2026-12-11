// Printable recovery cards and locally rendered QR codes.
//
// A recovery card is public information: account, trustee, public authorities
// and the fingerprint of that public state. It must never contain a private
// key. QR codes are rendered in the browser with the local `uqr` dependency;
// the payload is never sent to a QR service.

import { authorityCardSummary } from '../authorityFingerprint'
import { validateAccountName } from '../hive/hiveNames'

export const RECOVERY_CARD_VERSION = 1

function normaliseAccount (value) {
  return String(value || '').trim().replace(/^@/, '').toLowerCase()
}

function escapeHtml (value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function recoveryCardTrusteeLink (account, origin) {
  const name = normaliseAccount(account)
  if (validateAccountName(name)) return ''
  const base = String(origin || (typeof window !== 'undefined' ? window.location.origin : 'https://banksia.io')).replace(/\/+$/, '')
  return base + '/recovery/@' + name
}

/**
 * Build the printed/QR card model. `fingerprint` is the SHA-256 of the public
 * authority state; `trusteeRequestLink` is the public recovery request link
 * when one has been generated.
 */
export function buildRecoveryCard ({
  account,
  fingerprint,
  trusteeRequestLink = '',
  origin = '',
  generatedAt = Date.now()
} = {}) {
  const name = normaliseAccount(account?.name || account)
  const nameError = validateAccountName(name)
  if (nameError) throw new Error(nameError)
  const hash = String(fingerprint?.hash || fingerprint?.short || '').trim()
  if (!hash) throw new Error('A recovery card needs an authority fingerprint.')
  const recoveryAccount = normaliseAccount(account?.recovery_account)
  if (recoveryAccount && validateAccountName(recoveryAccount)) {
    throw new Error('The recovery account name on this account is not valid.')
  }
  const generated = Number(generatedAt)
  if (!Number.isFinite(generated) || generated <= 0) throw new Error('The recovery card timestamp is invalid.')

  const qrLink = String(trusteeRequestLink || '').trim() || recoveryCardTrusteeLink(name, origin)
  return {
    v: RECOVERY_CARD_VERSION,
    account: name,
    recoveryAccount,
    fingerprint: hash,
    shortFingerprint: String(fingerprint?.short || hash.slice(0, 16)),
    ownerUpdate: String(account?.last_owner_update || ''),
    permissions: authorityCardSummary(account),
    trusteeRequestLink: qrLink,
    recoveryPageLink: recoveryCardTrusteeLink(name, origin),
    generatedAt: generated,
    note: 'Public information only. Store this card separately from private keys. Anyone holding it can read the authorities, but it cannot sign anything.'
  }
}

/** QR payload: the trustee request link when present, otherwise the audit page. */
export function recoveryCardQrPayload (card) {
  return String(card?.trusteeRequestLink || card?.recoveryPageLink || '').trim()
}

export async function renderRecoveryCardQr (payload, {
  render = null,
  ecc = 'M',
  pixelSize = 5,
  border = 2
} = {}) {
  const text = String(payload || '').trim()
  if (!text) return ''
  try {
    const renderer = render || (await import('uqr')).renderSVG
    return renderer(text, { ecc, pixelSize, border })
  } catch {
    return ''
  }
}

function permissionRows (card) {
  return card.permissions.map(permission => {
    const keys = permission.keys.map(entry => escapeHtml(entry.key) + ' (weight ' + escapeHtml(entry.weight) + ')')
    const accounts = permission.accounts.map(entry => '@' + escapeHtml(entry.account) + ' (weight ' + escapeHtml(entry.weight) + ')')
    const members = [...keys, ...accounts]
    return '<tr><th scope="row">' + escapeHtml(permission.permission) + '</th>' +
      '<td>' + escapeHtml(permission.threshold) + '</td>' +
      '<td>' + (members.length ? members.join('<br>') : '<span class="muted">none</span>') + '</td></tr>'
  }).join('')
}

/**
 * A standalone printable HTML document. All values are escaped; the only
 * markup is generated here, so a hostile account field cannot inject script.
 */
export function renderRecoveryCardHtml (card, { qrSvg = '' } = {}) {
  const model = card
  if (!model?.account || !model?.fingerprint) throw new Error('A recovery card model is required.')
  const generated = new Date(model.generatedAt)
  const generatedLabel = Number.isFinite(generated.getTime()) ? generated.toISOString() : ''
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Hive recovery card — @${escapeHtml(model.account)}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 24px; background: #f4f2ed; color: #1b1a17; font: 14px/1.5 ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif; }
  .card { max-width: 720px; margin: 0 auto; padding: 28px; background: #fffdf8; border: 1px solid #d8d2c6; border-radius: 14px; }
  h1 { margin: 0 0 4px; font-size: 22px; }
  .eyebrow { color: #7a6f5e; font-size: 11px; letter-spacing: .08em; text-transform: uppercase; }
  .ident { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; margin-bottom: 18px; }
  .qr { flex: none; width: 128px; }
  .qr svg { display: block; width: 128px; height: 128px; }
  .qr figcaption { margin-top: 4px; color: #7a6f5e; font-size: 10px; text-align: center; }
  .facts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 18px; margin: 0 0 18px; padding: 0; }
  .facts div { min-width: 0; }
  dt { color: #7a6f5e; font-size: 11px; text-transform: uppercase; letter-spacing: .05em; }
  dd { margin: 1px 0 0; overflow-wrap: anywhere; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th, td { padding: 7px 8px; border-top: 1px solid #e4ded2; text-align: left; vertical-align: top; font-size: 12px; }
  thead th { border-top: 0; color: #7a6f5e; font-size: 10px; text-transform: uppercase; letter-spacing: .05em; }
  .muted { color: #8a8070; }
  .note { margin-top: 18px; padding: 10px 12px; border: 1px solid #e0d6c4; border-radius: 8px; background: #fbf7ee; font-size: 12px; }
  footer { margin-top: 18px; color: #7a6f5e; font-size: 10px; }
  @media print {
    body { padding: 0; background: #fff; }
    .card { max-width: none; border: 0; border-radius: 0; padding: 12mm; }
    a { color: inherit; text-decoration: none; }
    .no-print { display: none; }
  }
  @media (max-width: 560px) {
    body { padding: 10px; }
    .card { padding: 16px; }
    .ident { flex-direction: column; }
    .facts { grid-template-columns: 1fr; }
  }
</style>
</head>
<body>
<main class="card">
  <div class="ident">
    <div>
      <div class="eyebrow">Hive account recovery card</div>
      <h1>@${escapeHtml(model.account)}</h1>
      <div class="muted">Generated ${escapeHtml(generatedLabel)}</div>
    </div>
    ${qrSvg ? `<figure class="qr">${qrSvg}<figcaption>Scan to open the recovery console</figcaption></figure>` : ''}
  </div>
  <dl class="facts">
    <div><dt>Recovery account (trustee)</dt><dd>${model.recoveryAccount ? '@' + escapeHtml(model.recoveryAccount) : '<span class="muted">not set</span>'}</dd></div>
    <div><dt>Authority fingerprint</dt><dd><code>${escapeHtml(model.fingerprint)}</code></dd></div>
    <div><dt>Short fingerprint</dt><dd><code>${escapeHtml(model.shortFingerprint)}</code></dd></div>
    <div><dt>Last owner update</dt><dd>${model.ownerUpdate ? escapeHtml(model.ownerUpdate) : '<span class="muted">unknown</span>'}</dd></div>
  </dl>
  <h2>Public authorities</h2>
  <table>
    <thead><tr><th scope="col">Permission</th><th scope="col">Threshold</th><th scope="col">Keys and accounts</th></tr></thead>
    <tbody>${permissionRows(model)}</tbody>
  </table>
  <p class="note">${escapeHtml(model.note)}</p>
  <footer>
    ${model.trusteeRequestLink ? 'Trustee link: <code>' + escapeHtml(model.trusteeRequestLink) + '</code><br>' : ''}
    Banksia · banksia.io/recovery
  </footer>
</main>
</body>
</html>`
}

/** Printable card as a Blob-safe string; the caller owns download/print. */
export function recoveryCardFilename (card) {
  const name = normaliseAccount(card?.account) || 'account'
  return name + '-recovery-card.html'
}
