#!/usr/bin/env bun
//
// Build, sign and broadcast the Banksia custom-domain product.
//
// Default is print-only. Use --broadcast with a posting WIF in the environment;
// the script verifies the key is the author's posting key before signing.
//
//   bun scripts/publish-custom-domain-product.mjs --status 2 --price 3.000
//   read -s HIVE_POSTING_WIF && export HIVE_POSTING_WIF
//   bun scripts/publish-custom-domain-product.mjs --broadcast --status 2 --price 3.000
//   # after the live test, same command with --status 1 to edit the post
//
// The WIF is never printed, stored or passed as a CLI argument.

// Load .env so HIVE_POSTING_WIF can come from the gitignored file.
import './lib/env.mjs'
import {
  buildCustomDomainProductOperation
} from '../src/services/customDomains.js'
import { broadcastOperations, toPublicKey } from '../src/services/hive/hiveTx.js'

const AUTHOR = 'banksia-io'

function arg (name, fallback = '') {
  const index = process.argv.indexOf('--' + name)
  if (index === -1) return fallback
  return process.argv[index + 1] || fallback
}

function flag (name) {
  return process.argv.includes('--' + name)
}

async function rpc (method, params) {
  const response = await fetch('https://api.hive.blog', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
  })
  if (!response.ok) throw new Error('Hive RPC returned ' + response.status)
  const body = await response.json()
  if (body.error) throw new Error(body.error.message || 'Hive RPC error')
  return body.result
}

async function verifyPostingKey (wif) {
  const accounts = await rpc('condenser_api.get_accounts', [[AUTHOR]])
  const account = Array.isArray(accounts) ? accounts[0] : null
  if (!account) throw new Error('@' + AUTHOR + ' does not exist')
  const keys = (account.posting && account.posting.key_auths || []).map(item => item[0])
  const publicKey = await toPublicKey(wif)
  if (!keys.includes(publicKey)) {
    throw new Error('The supplied WIF is not the posting key for @' + AUTHOR)
  }
}

async function main () {
  const oneTime = flag('one-time')
  const operation = buildCustomDomainProductOperation({
    account: AUTHOR,
    permlink: arg('permlink', oneTime ? 'custom-domain-annual' : 'custom-domain'),
    title: arg('title', ''),
    price: arg('price', oneTime ? '30.000 HBD' : '3.000 HBD'),
    recurrenceHours: Number(arg('recurrence', oneTime ? '8760' : '730')),
    executions: Number(arg('executions', oneTime ? '1' : '24')),
    plan: arg('plan', oneTime ? 'annual' : 'domain'),
    oneTime,
    status: Number(arg('status', '2')),
    cnameTarget: arg('cname-target', 'domains.banksia.io')
  })
  if (!operation) throw new Error('The product arguments are invalid')

  const [, body] = operation
  const output = {
    operation,
    metadata: JSON.parse(body.json_metadata),
    posting: 'Publish with @' + body.author + ' posting authority.'
  }

  if (!flag('broadcast')) {
    process.stdout.write(JSON.stringify(output, null, 2) + '\n')
    return
  }

  const wif = String(process.env.HIVE_POSTING_WIF || '').trim()
  if (!wif) {
    throw new Error('Set HIVE_POSTING_WIF for --broadcast; do not pass it as a CLI argument')
  }
  await verifyPostingKey(wif)
  const result = await broadcastOperations([operation], wif)
  process.stdout.write(JSON.stringify({
    tx_id: result && (result.tx_id || result.txId || ''),
    status: result && result.status,
    author: body.author,
    permlink: body.permlink,
    status_field: output.metadata.status,
    price: output.metadata.price
  }, null, 2) + '\n')
}

main().catch(error => {
  console.error('error: ' + (error && error.message ? error.message : error))
  process.exit(1)
})
