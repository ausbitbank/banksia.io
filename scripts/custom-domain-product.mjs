#!/usr/bin/env node
// Print the exact Banksia custom-domain product operation for @banksia-io.
//
// This script never signs and never touches a key. It exists so the operator
// can publish the product through their normal review/queue tooling instead of
// hand-editing JSON metadata.
//
//   node scripts/custom-domain-product.mjs
//   node scripts/custom-domain-product.mjs --price 7.000 --executions 24
//   node scripts/custom-domain-product.mjs --json > /tmp/custom-domain-product.json

import {
  buildCustomDomainProductOperation
} from '../src/services/customDomains.js'

function arg (name, fallback = '') {
  const index = process.argv.indexOf('--' + name)
  if (index === -1) return fallback
  return process.argv[index + 1] || fallback
}

function flag (name) {
  return process.argv.includes('--' + name)
}

const oneTime = flag('one-time')
const operation = buildCustomDomainProductOperation({
  account: arg('account', 'banksia-io'),
  permlink: arg('permlink', oneTime ? 'custom-domain-annual' : 'custom-domain'),
  title: arg('title', ''),
  price: arg('price', oneTime ? '30.000 HBD' : '3.000 HBD'),
  recurrenceHours: Number(arg('recurrence', oneTime ? '8760' : '730')),
  executions: Number(arg('executions', oneTime ? '1' : '24')),
  plan: arg('plan', oneTime ? 'annual' : 'domain'),
  oneTime,
  status: Number(arg('status', '1')),
  cnameTarget: arg('cname-target', 'domains.banksia.io')
})

if (!operation) {
  console.error('error: the product arguments are invalid')
  process.exit(1)
}

const [, body] = operation
const output = {
  operation,
  metadata: JSON.parse(body.json_metadata),
  posting: 'Publish with @' + body.author + ' posting authority. The control plane reads this post; it never signs.'
}

if (process.argv.includes('--json')) {
  process.stdout.write(JSON.stringify(output, null, 2) + '\n')
} else {
  console.log(JSON.stringify(output, null, 2))
}
