#!/usr/bin/env bun
// Publish the Wild Index demo to @banksia-demo (or another account).
//
// Dry run by default: prints every operation and never asks for a key.
//
//   bun scripts/blog-demo-publish.mjs
//   HIVE_POSTING_WIF=... bun scripts/blog-demo-publish.mjs --broadcast
//
// The posting key is read from the environment or the gitignored .env. It is
// never written to disk by this script, logged or included in the generated
// operations.

import './lib/env.mjs'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BLOG_MAX_CSS_DECODED } from '../src/config/blog.js'
import { encodeBlogCss } from '../src/services/blog/blogCss.js'
import { mergeBlogMetadata, normalizeBlogSettings, sanitizeBlogCss } from '../src/services/blog/blogSettings.js'
import { parseAccountMetadata } from '../src/services/account/accountMetadata.js'
import { broadcastOperations } from '../src/services/hive/hiveTx.js'
import { DEFAULT_HIVE_NODE } from '../src/services/hive/hiveNodes.js'
import { ignoreError } from '../src/utils/bestEffort.js'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const DEMO = resolve(ROOT, 'demo/blog-banksia-demo')
const DEFAULT_ACCOUNT = 'banksia-demo'
const ROOT_POST_INTERVAL_MS = 5 * 60 * 1000
const DEFAULT_ROOT_WAIT_MS = ROOT_POST_INTERVAL_MS + 15 * 1000

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

function arg (name, fallback = null) {
  const index = process.argv.indexOf(name)
  return index === -1 ? fallback : process.argv[index + 1] ?? true
}

function has (name) {
  return process.argv.includes(name)
}

async function rpc (method, params) {
  const response = await fetch(DEFAULT_HIVE_NODE, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
  })
  if (!response.ok) throw new Error('Hive RPC returned ' + response.status)
  const body = await response.json()
  if (body.error) throw new Error(body.error.message || 'Hive RPC error')
  return body.result
}

function chainTimeMs (value) {
  if (!value) return 0
  const parsed = Date.parse(/Z$/.test(value) ? value : value + 'Z')
  return Number.isFinite(parsed) ? parsed : 0
}

async function chainNowMs () {
  const props = await rpc('condenser_api.get_dynamic_global_properties', [])
  return chainTimeMs(props && props.time) || Date.now()
}

async function lastRootPostMs (accountName) {
  const rows = await rpc('condenser_api.get_accounts', [[accountName]])
  return chainTimeMs(Array.isArray(rows) && rows[0] && rows[0].last_root_post)
}

function isRootComment (operation) {
  return operation[0] === 'comment' && !operation[1].parent_author
}

function formatWait (ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return Math.floor(seconds / 60) + 'm ' + String(seconds % 60).padStart(2, '0') + 's'
}

async function loadDemo () {
  const blog = JSON.parse(await readFile(resolve(DEMO, 'blog.json'), 'utf8'))
  const css = sanitizeBlogCss(await readFile(resolve(DEMO, 'custom.css'), 'utf8'), { max: BLOG_MAX_CSS_DECODED })
  const data = JSON.parse(await readFile(resolve(DEMO, 'posts.json'), 'utf8'))
  const storedCss = await encodeBlogCss(css)
  return { blog: { ...blog, css: storedCss }, data, sourceBytes: css.length, storedBytes: storedCss.length }
}

function profileMetadata (existing, profile) {
  const parsed = parseAccountMetadata(existing)
  if (!parsed.ok) throw new Error('The account posting metadata is not valid JSON; refusing to replace it.')
  const value = parsed.value
  if (!value.profile || !value.profile.name) value.profile = { ...profile }
  return JSON.stringify(value)
}

function commentOperation (account, post) {
  let metadata = {}
  try { metadata = JSON.parse(post.json_metadata || '{}') } catch { ignoreError() }
  const parent = Array.isArray(metadata.tags) && metadata.tags[0] ? metadata.tags[0] : post.category || 'hive'
  return ['comment', {
    parent_author: '',
    parent_permlink: parent,
    author: account,
    permlink: post.permlink,
    title: post.title,
    body: post.body,
    json_metadata: JSON.stringify(metadata)
  }]
}

async function main () {
  const accountName = String(arg('--account', DEFAULT_ACCOUNT)).toLowerCase()
  const broadcast = has('--broadcast')
  const waitMs = Math.max(ROOT_POST_INTERVAL_MS, Number(arg('--interval', DEFAULT_ROOT_WAIT_MS)) || DEFAULT_ROOT_WAIT_MS)
  const { blog, data, sourceBytes, storedBytes } = await loadDemo()
  const accounts = await rpc('condenser_api.get_accounts', [[accountName]])
  const account = Array.isArray(accounts) ? accounts[0] : null

  if (!account) {
    console.error('@' + accountName + ' does not exist on Hive yet.')
    process.exitCode = 1
    return
  }

  const withProfile = profileMetadata(account.posting_json_metadata, data.profile)
  const validated = normalizeBlogSettings(blog, { account: { ...account, posting_json_metadata: withProfile } })
  if (!validated.ok) {
    console.error('Demo settings are invalid:\n' + validated.errors.join('\n'))
    process.exitCode = 1
    return
  }
  validated.settings.updatedAt = new Date().toISOString()
  const merged = mergeBlogMetadata(withProfile, validated.settings)
  if (!merged.ok) {
    console.error(merged.error)
    process.exitCode = 1
    return
  }

  console.log('@' + accountName)
  console.log('CSS: ' + sourceBytes + ' source chars → ' + storedBytes + ' stored chars')
  console.log('Posting metadata: ' + merged.text.length + ' bytes')
  console.log('')

  // Publish the blog settings first so the live design can be checked while the
  // five-minute root-post interval paces the remaining posts.
  const operations = [['account_update2', {
    account: accountName,
    json_metadata: '',
    posting_json_metadata: merged.text,
    extensions: []
  }]]
  // posts.json is newest-first for the mock. Broadcast oldest-first so Hive's
  // chain timestamps produce the same newest-first archive order.
  for (const post of [...data.posts].reverse()) {
    let existing = null
    try {
      existing = await rpc('condenser_api.get_content', [accountName, post.permlink])
    } catch {
      // Hive returns an assertion error rather than null for a missing post.
      ignoreError()
    }
    if (existing && existing.author) {
      console.log('skip  @' + accountName + '/' + post.permlink + ' (already exists)')
      continue
    }
    console.log('queue @' + accountName + '/' + post.permlink + ' — ' + post.title)
    operations.push(commentOperation(accountName, post))
  }

  if (!broadcast) {
    console.log('\nDry run. Operations:')
    console.log(JSON.stringify(operations, null, 2))
    console.log('\nRe-run with --broadcast and HIVE_POSTING_WIF in the environment to publish.')
    return
  }

  const wif = process.env.HIVE_POSTING_WIF
  if (!wif) {
    console.error('HIVE_POSTING_WIF is required for --broadcast.')
    process.exitCode = 1
    return
  }

  const rootCount = operations.filter(isRootComment).length
  console.log('Hive allows one root post every 5 minutes. ' + rootCount + ' root post(s) remaining; this run will pace them automatically.')
  let lastRoot = chainTimeMs(account.last_root_post)

  for (const operation of operations) {
    const label = operation[0] === 'comment'
      ? '@' + operation[1].author + '/' + operation[1].permlink
      : operation[0]
    const root = isRootComment(operation)

    if (root) {
      const wait = lastRoot + waitMs - await chainNowMs()
      if (wait > 0) {
        console.log('wait  ' + formatWait(wait) + ' for the Hive root-post interval before ' + label)
        await sleep(wait)
      }
    }

    let attempts = 0
    while (true) {
      try {
        const result = await broadcastOperations([operation], wif)
        console.log('sent  ' + label + ' → ' + (result?.tx_id || JSON.stringify(result)))
        break
      } catch (error) {
        const message = error && error.message ? error.message : String(error)
        const intervalMiss = root && /HIVE_MIN_ROOT_COMMENT_INTERVAL|once every 5 minutes/i.test(message)
        if (intervalMiss && attempts < 4) {
          attempts += 1
          lastRoot = await lastRootPostMs(accountName)
          const wait = Math.max(30 * 1000, lastRoot + waitMs - await chainNowMs())
          console.log('wait  ' + formatWait(wait) + ' — Hive still has the root-post interval open; retrying ' + label)
          await sleep(wait)
          continue
        }
        console.error('failed ' + label + ': ' + message)
        process.exitCode = 1
        return
      }
    }

    if (root) {
      await sleep(2000)
      lastRoot = await lastRootPostMs(accountName)
    }
  }

  console.log('\nPublished. Open https://banksia-demo.banksia.io/ in a minute.')
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
