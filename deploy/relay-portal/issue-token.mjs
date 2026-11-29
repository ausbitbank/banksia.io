#!/usr/bin/env node
// Issue a one-time upload link after a relay subscription payment is verified.

import { randomBytes } from 'node:crypto'
import { join, resolve } from 'node:path'
import { isProduct, normalizeAccount, tenantRecord, writeFileAtomic } from './lib.mjs'

function arg (name, fallback = '') {
  const index = process.argv.indexOf('--' + name)
  if (index === -1) return fallback
  return process.argv[index + 1] || fallback
}

const blog = normalizeAccount(arg('blog'))
const relayAccount = normalizeAccount(arg('relay-account', process.env.PORTAL_ACCOUNT || 'ausbit-relay'))
const product = String(arg('product', blog ? blog + '/membership' : '')).trim().toLowerCase()
const hours = Math.max(1, Math.min(168, Number(arg('hours', '24')) || 24))
const dataDir = resolve(arg('data-dir', process.env.PORTAL_DATA_DIR || './data'))
const origin = String(arg('origin', process.env.PORTAL_ORIGIN || 'https://relay.ausbit.dev')).replace(/\/$/, '')

const tenant = tenantRecord({ blog, product, relayAccount })
if (!tenant || !isProduct(product)) {
  console.error('usage: node issue-token.mjs --blog <blog> [--product <blog>/membership] [--relay-account ausbit-relay] [--hours 24]')
  process.exit(2)
}

const token = randomBytes(32).toString('base64url')
const now = Date.now()
const record = {
  token,
  blog: tenant.blog,
  product: tenant.product,
  relayAccount: tenant.relayAccount,
  createdAt: new Date(now).toISOString(),
  expiresAt: new Date(now + hours * 60 * 60 * 1000).toISOString(),
  usedAt: null
}
await writeFileAtomic(join(dataDir, 'tokens', token + '.json'), JSON.stringify(record, null, 2), 0o600)
console.log(origin + '/u/' + token)
