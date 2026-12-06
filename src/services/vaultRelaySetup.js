// Copyable operator handoff for the open-source Banksia Vault relay.
//
// The creator dashboard exports an encrypted bundle; the relay operator runs
// the relay CLI on a host they control. These helpers keep the command block in
// sync with the relay's documented `init` / `doctor` / `run` flow.

import { VAULT_RELAY_REPO_URL } from 'src/config/relay'

function shellQuote (value) {
  const text = String(value || '').trim()
  if (!text) return ''
  if (/^[A-Za-z0-9_./:@=-]+$/.test(text)) return text
  return "'" + text.replace(/'/g, "'\\''") + "'"
}

/**
 * Commands an operator runs after receiving a relay bundle.
 *
 * @param {{ blog?: string, product?: string, products?: string[], relayAccount?: string,
 *   bundleName?: string, container?: string }} input
 * @returns {{ lines: string[], text: string, repoUrl: string }}
 */
export function relayOperatorCommands ({
  blog = '',
  product = '',
  products = [],
  relayAccount = '',
  bundleName = 'relay-bundle.json',
  container = ''
} = {}) {
  const owner = String(blog || '').trim().toLowerCase()
  const productRefs = [...new Set(
    (Array.isArray(products) ? products : [])
      .map(value => String(value || '').trim().toLowerCase())
      .filter(Boolean)
      .concat(String(product || '').trim().toLowerCase())
      .filter(Boolean)
  )]
  const relay = String(relayAccount || '').trim().toLowerCase()
  const bundle = String(bundleName || 'relay-bundle.json').trim() || 'relay-bundle.json'
  const containerName = String(container || '').trim().toLowerCase()
  const lines = [
    'git clone ' + VAULT_RELAY_REPO_URL + '.git',
    'cd banksia-vault-relay',
    'npm ci',
    'npm run build'
  ]
  if (owner && productRefs.length && relay) {
    lines.push(
      'node dist/cli.js init --blog ' + shellQuote(owner) +
      productRefs.map(ref => ' --product ' + shellQuote(ref)).join('') +
      ' --relay-account ' + shellQuote(relay) +
      (containerName && containerName !== 'banksia-vault'
        ? ' --container ' + shellQuote(containerName)
        : '') +
      ' --bundle ' + shellQuote('./' + bundle) +
      // Lazy period rotation only uploads when the creator publishes. Let an
      // approved bundle keep working across a month boundary in between.
      ' --allow-stale-bundle'
    )
  } else {
    lines.push('node dist/cli.js init')
  }
  lines.push('node dist/cli.js doctor')
  lines.push('node dist/cli.js run --dry-run')
  lines.push('node dist/cli.js run')
  return { lines, text: lines.join('\n'), repoUrl: VAULT_RELAY_REPO_URL }
}

/** Same handoff as copyable Markdown for a support thread or runbook. */
export function relayOperatorMarkdown (options = {}) {
  const { text, repoUrl } = relayOperatorCommands(options)
  return [
    'Self-hosted relay: ' + repoUrl,
    '',
    '```bash',
    text,
    '```'
  ].join('\n')
}
