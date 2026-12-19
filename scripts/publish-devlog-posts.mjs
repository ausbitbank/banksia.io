#!/usr/bin/env node
// Publish the prepared devlog and feature tours as @banksia-io.
//
// Dry run by default: prints the exact operations and metadata, never asks for
// a key. The key is read from HIVE_POSTING_WIF in the gitignored .env and is
// never logged, echoed, passed as a CLI argument, or written to disk.
// Publishing runs check --strict (coverage + repeat + editorial gates) first,
// records the published URL in docs/devlog-posts.json automatically, and
// discovers prepared posts from .devlog/<slug>/ instead of a hand-edited list.
//
//   node scripts/publish-devlog-posts.mjs
//   node scripts/publish-devlog-posts.mjs --only tour-composer-visual
//   HIVE_POSTING_WIF=... node scripts/publish-devlog-posts.mjs --broadcast
//   node scripts/publish-devlog-posts.mjs --edit --broadcast --only 2026-12-05 \
//     --insert-after "Last time: ..." --insert "This is part one of two. ..."
//   node scripts/publish-devlog-posts.mjs --edit --broadcast --only 2026-12-05-part-two \
//     --replace-old "get-hive.blog" --replace-new 'get-hive.b\*\*g'
//
// The script verifies the WIF is in @banksia-io's posting authority, refuses to
// overwrite an existing permlink unless --replace is passed, HEAD-checks every
// image, waits out the chain's 5-minute root-post interval between posts, and
// requires each post to declare AI usage both in the body and in
// json_metadata.ai_tools.
//
// --edit fetches the live body and metadata first, then applies a targeted
// --insert-after/--insert patch (or an explicit --body file). It refuses to
// remove any live image and preserves json_metadata verbatim, so manual header
// images and other on-chain edits survive. It sends only the comment operation;
// no comment_options and no duplicate reblog.

import './lib/env.mjs'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Transaction, PrivateKey, config as hiveConfig } from 'hive-tx'
import { AI_TOOL_KEYS, AI_USAGE_LINE, AI_USAGE_TOOLS, DESCRIPTION_MAX } from './lib/devlog/config.mjs'
import { check } from './lib/devlog/check.mjs'
import { readPublishedPosts, recordPublishedPost } from './lib/devlog/history.mjs'
import { pollProblems } from './lib/devlog/poll.mjs'
import { ignoreError } from '../src/utils/bestEffort.js'

const ACCOUNT = 'banksia-io'
const ROOT_POST_INTERVAL_MS = 5 * 60 * 1000
const ROOT_POST_BUFFER_MS = 15 * 1000
const HIVE_NODES = [
  'https://api.hive.blog',
  'https://api.deathwing.me',
  'https://hive-api.arcange.eu'
]
const MAX_BODY_BYTES = 65_535
const MAX_TITLE_CHARS = 255
const MAX_DESCRIPTION_CHARS = DESCRIPTION_MAX
const MAX_TAGS = 5
// The build series is drafted and edited with AI help. Every prepared post must
// carry this declaration; override per post only when the actual usage differs.
const DEFAULT_AI_TOOLS = AI_USAGE_TOOLS
const AI_USAGE_MARKER = /\*\*AI usage:\*\*/i

// Optional metadata overrides for legacy posts and tours. New posts take their
// tags, type and AI declarations from .devlog/<slug>/meta.json, so publishing
// no longer needs a hand-edited list.
const POSTS = [
  {
    slug: '2026-12-18',
    permlink: '2026-12-18',
    file: 'docs/blog/2026-12-18.md',
    tags: ['hive-139531', 'banksia', 'devlog', 'wrapped', 'themes'],
    users: [],
    aiTools: DEFAULT_AI_TOOLS
  },
  {
    slug: 'tour-moderation',
    permlink: 'tour-moderation',
    file: 'docs/blog/tour-moderation.md',
    tags: ['hive-139531', 'banksia', 'feature-tour', 'moderation', 'safety'],
    users: [],
    aiTools: DEFAULT_AI_TOOLS
  },
  {
    slug: '2026-12-13',
    permlink: '2026-12-13',
    file: 'docs/blog/2026-12-13.md',
    tags: ['hive-139531', 'banksia', 'devlog', 'polls', 'themes'],
    users: [],
    aiTools: DEFAULT_AI_TOOLS
  },
  {
    slug: '2026-12-09',
    permlink: '2026-12-09',
    file: 'docs/blog/2026-12-09.md',
    tags: ['hive-139531', 'banksia', 'devlog', 'vault', 'themes'],
    users: ['hiveuprss'],
    aiTools: DEFAULT_AI_TOOLS
  },
  {
    slug: 'tour-composer-visual',
    permlink: 'tour-composer-visual',
    file: 'docs/blog/tour-composer-visual.md',
    tags: ['hive-139531', 'banksia', 'feature-tour', 'writing', 'composer'],
    users: [],
    aiTools: DEFAULT_AI_TOOLS
  },
  {
    slug: 'tour-relay-operator',
    permlink: 'tour-relay-operator',
    file: 'docs/blog/tour-relay-operator.md',
    tags: ['hive-139531', 'banksia', 'feature-tour', 'vault', 'relay'],
    users: [],
    aiTools: DEFAULT_AI_TOOLS
  },
  {
    slug: '2026-12-05',
    permlink: '2026-12-05',
    file: 'docs/blog/2026-12-05.md',
    tags: ['hive-139531', 'banksia', 'devlog', 'writing', 'vault'],
    users: ['hiveuprss'],
    aiTools: DEFAULT_AI_TOOLS
  },
  {
    slug: '2026-12-05-part-two',
    permlink: '2026-12-05-part-two',
    file: 'docs/blog/2026-12-05-part-two.md',
    tags: ['hive-139531', 'banksia', 'devlog', 'recovery', 'markets'],
    users: ['hiveuprss', 'hiveb3'],
    aiTools: DEFAULT_AI_TOOLS
  }
]

function discoverPosts (only) {
  const overrides = new Map(POSTS.map(post => [post.slug, post]))
  const publishedSlugs = new Set(readPublishedPosts().map(post => post.slug))
  const slugs = readdirSync(resolve('docs/blog'))
    .filter(file => file.endsWith('.md'))
    .map(file => file.replace(/\.md$/, ''))
    .filter(slug => {
      if (only) return slug === only
      if (publishedSlugs.has(slug)) return false
      return existsSync(resolve(`.devlog/${slug}/meta.json`))
    })
    .sort()
    .reverse()
  return slugs.map(slug => {
    const override = overrides.get(slug) || {}
    const metaPath = resolve(`.devlog/${slug}/meta.json`)
    const meta = existsSync(metaPath) ? JSON.parse(readFileSync(metaPath, 'utf8')) : {}
    const type = override.type || meta.type ||
      (slug.startsWith('tour-') || existsSync(resolve(`.devlog/${slug}/tour.json`)) ? 'tour' : 'devlog')
    return {
      slug,
      permlink: override.permlink || slug,
      file: `docs/blog/${slug}.md`,
      type,
      tags: override.tags || meta.tags || [],
      users: override.users || meta.users || [],
      aiTools: override.aiTools || meta.aiTools || DEFAULT_AI_TOOLS
    }
  })
}

hiveConfig.nodes = HIVE_NODES
hiveConfig.timeout = 30_000
hiveConfig.retry = 2

const args = process.argv.slice(2)
const has = name => args.includes(name)
const arg = (name, fallback = '') => {
  const index = args.indexOf(name)
  return index === -1 ? fallback : args[index + 1] ?? fallback
}
const sleep = ms => new Promise(resolveSleep => setTimeout(resolveSleep, ms))

async function rpc (method, params, nodeIndex = 0) {
  const node = HIVE_NODES[nodeIndex]
  if (!node) throw new Error('No Hive node left to try')
  try {
    const response = await fetch(node, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: AbortSignal.timeout(20_000)
    })
    if (!response.ok) throw new Error(`${node} returned HTTP ${response.status}`)
    const body = await response.json()
    if (body.error) {
      const error = new Error(body.error.message || `${node} returned a JSON-RPC error`)
      error.rpc = body.error
      throw error
    }
    return body.result
  } catch (error) {
    // A JSON-RPC error is a valid answer from a reachable node; only fall back
    // on transport/HTTP failures.
    if (error.rpc) throw error
    if (nodeIndex + 1 >= HIVE_NODES.length) throw error
    return rpc(method, params, nodeIndex + 1)
  }
}

function parseChainTime (value) {
  if (!value) return 0
  const text = String(value)
  const parsed = Date.parse(/[zZ]$/.test(text) ? text : `${text}Z`)
  return Number.isFinite(parsed) ? parsed : 0
}

function assert (condition, message) {
  if (!condition) throw new Error(message)
}

function bytes (text) {
  return Buffer.byteLength(String(text || ''), 'utf8')
}

function readPoll (slug) {
  const path = resolve(`.devlog/${slug}/poll.json`)
  if (!existsSync(path)) return null
  const poll = JSON.parse(readFileSync(path, 'utf8'))
  const problems = pollProblems(poll)
  assert(!problems.length, `${slug}: poll definition is invalid — ${problems.join(' ')}`)
  return poll
}

function readPost (post) {
  const markdown = readFileSync(resolve(post.file), 'utf8')
  const heading = /^#\s+(.+)\r?\n/.exec(markdown)
  assert(heading, `${post.file} has no H1 title`)
  const title = heading[1].trim()
  const body = markdown.slice(heading[0].length).trimStart()
  const meta = JSON.parse(readFileSync(resolve(`.devlog/${post.slug}/meta.json`), 'utf8'))
  const description = String(meta.description || '').trim()
  const images = [...new Set(
    [...body.matchAll(/!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/g)].map(match => match[1])
  )]
  const videos = [...new Set(
    [...body.matchAll(/https?:\/\/[^)\s]+\.(?:mp4|webm)(?:[?#][^)\s]*)?/gi)].map(match => match[0])
  )]
  return { ...post, title, body, description, images, videos, meta, poll: readPoll(post.slug) }
}

function buildMetadata (post) {
  const metadata = {
    app: 'banksia.io',
    format: 'markdown',
    tags: post.tags,
    language: 'en',
    image: post.images.slice(0, 20),
    description: post.description,
    author: ACCOUNT
  }
  if (post.users.length) metadata.users = post.users
  if (post.aiTools.length) {
    metadata.ai_tools = post.aiTools.reduce((tools, key) => {
      tools[key] = true
      return tools
    }, {})
  }
  // Hive Open Polls keys turn the same post into an article with a poll card.
  if (post.poll) Object.assign(metadata, post.poll)
  return metadata
}

function isCommunityTag (tag) {
  return /^hive-\d+$/.test(String(tag || ''))
}

/**
 * The `follow`/`reblog` operation Hivemind reads to show a post on an account's
 * blog. A root post in a community does not land on the author's blog by
 * itself, so a community post gets this operation in the same transaction.
 */
function reblogOperation (permlink) {
  return ['custom_json', {
    required_auths: [],
    required_posting_auths: [ACCOUNT],
    id: 'follow',
    json: JSON.stringify(['reblog', {
      account: ACCOUNT,
      author: ACCOUNT,
      permlink
    }])
  }]
}

function shouldReblog (post) {
  return !has('--no-reblog') && isCommunityTag(post.tags[0])
}

function buildOperations (post) {
  const metadata = buildMetadata(post)
  const operations = [
    ['comment', {
      parent_author: '',
      parent_permlink: post.tags[0],
      author: ACCOUNT,
      permlink: post.permlink,
      title: post.title,
      body: post.body,
      json_metadata: JSON.stringify(metadata)
    }],
    ['comment_options', {
      author: ACCOUNT,
      permlink: post.permlink,
      max_accepted_payout: '100000.000 HBD',
      percent_hbd: 5000,
      allow_votes: true,
      allow_curation_rewards: true,
      extensions: []
    }]
  ]
  if (shouldReblog(post)) operations.push(reblogOperation(post.permlink))
  return operations
}

function validatePost (post) {
  assert(post.title.length <= MAX_TITLE_CHARS, `${post.permlink}: title is longer than ${MAX_TITLE_CHARS} characters`)
  assert(bytes(post.body) <= MAX_BODY_BYTES, `${post.permlink}: body is ${bytes(post.body)} bytes, over the Hive limit`)
  assert(post.description.length > 0, `${post.permlink}: missing description`)
  assert(post.description.length <= MAX_DESCRIPTION_CHARS, `${post.permlink}: description is ${post.description.length}/${MAX_DESCRIPTION_CHARS} characters`)
  assert(post.tags.length > 0 && post.tags.length <= MAX_TAGS, `${post.permlink}: expected 1-${MAX_TAGS} tags`)
  for (const tag of post.tags) assert(/^[a-z0-9-]+$/.test(tag), `${post.permlink}: invalid tag "${tag}"`)
  assert(post.images.length > 0, `${post.permlink}: no images found in the body`)
  assert(new RegExp(`^[a-z0-9][a-z0-9-]{0,254}$`).test(post.permlink), `${post.permlink}: invalid permlink`)
  assert(post.aiTools.length > 0, `${post.permlink}: no AI usage declared; add aiTools to the POSTS entry`)
  for (const tool of post.aiTools) {
    assert(AI_TOOL_KEYS.includes(tool), `${post.permlink}: unknown AI tool "${tool}"; use ${AI_TOOL_KEYS.join(', ')}`)
  }
  assert(AI_USAGE_MARKER.test(post.body), `${post.permlink}: body is missing the "**AI usage:**" disclosure`)
}

async function checkImages (post) {
  for (const url of [...post.images, ...(post.videos || [])]) {
    const response = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(20_000) })
    assert(response.ok, `${post.permlink}: media is not reachable (${response.status}): ${url}`)
  }
}

async function existingPost (permlink) {
  try {
    const result = await rpc('condenser_api.get_content', [ACCOUNT, permlink])
    return result && result.author ? result : null
  } catch (error) {
    // Hive returns a JSON-RPC "does not exist" error rather than null for a
    // missing content object; that is the expected "new post" case.
    if (/does not exist/i.test(error.message)) return null
    throw error
  }
}

async function verifyPostingKey (wif) {
  const publicKey = PrivateKey.from(wif).createPublic().toString()
  const accounts = await rpc('condenser_api.get_accounts', [[ACCOUNT]])
  const account = Array.isArray(accounts) ? accounts[0] : null
  assert(account, `@${ACCOUNT} could not be loaded`)
  const postingKeys = (account.posting && account.posting.key_auths) || []
  const match = postingKeys.some(([key]) => key === publicKey)
  assert(match, `The supplied key is not in @${ACCOUNT}'s posting authority (derived ${publicKey})`)
  return { publicKey, account }
}

async function waitForRootSlot () {
  const [accounts, props] = await Promise.all([
    rpc('condenser_api.get_accounts', [[ACCOUNT]]),
    rpc('condenser_api.get_dynamic_global_properties', [])
  ])
  const lastRoot = parseChainTime(accounts && accounts[0] && accounts[0].last_root_post)
  const chainNow = parseChainTime(props && props.time) || Date.now()
  const wait = lastRoot + ROOT_POST_INTERVAL_MS + ROOT_POST_BUFFER_MS - chainNow
  if (wait <= 0) return
  if (has('--no-wait')) {
    console.log(`  ! ${ACCOUNT} posted a root post less than 5 minutes ago; --no-wait set, broadcasting anyway`)
    return
  }
  const until = new Date(Date.now() + wait)
  console.log(`  waiting ${Math.ceil(wait / 1000)}s for the root-post interval (until ${until.toISOString()})`)
  let remaining = wait
  while (remaining > 0) {
    await sleep(Math.min(30_000, remaining))
    remaining -= 30_000
    if (remaining > 0) console.log(`  … ${Math.ceil(remaining / 1000)}s left`)
  }
}

function printPost (post) {
  const metadata = buildMetadata(post)
  const operations = buildOperations(post)
  console.log(`\n${post.permlink}`)
  console.log(`  title       ${post.title}`)
  console.log(`  tags        ${post.tags.join(', ')}`)
  console.log(`  description ${post.description.length}/${MAX_DESCRIPTION_CHARS} — ${post.description}`)
  console.log(`  body        ${bytes(post.body).toLocaleString()} bytes`)
  console.log(`  images      ${post.images.length}`)
  for (const image of post.images) console.log(`              ${image}`)
  console.log(`  ai usage    ${post.aiTools.join(', ')}`)
  if (post.poll) console.log(`  poll        ${post.poll.question} (${post.poll.choices.join(' / ')})`)
  console.log(`  metadata    ${JSON.stringify(metadata)}`)
  console.log(`  operations  ${operations.map(([name]) => name).join(', ')}`)
  console.log(`  reblog      ${shouldReblog(post) ? 'same transaction (community post)' : 'no'}`)
}

async function broadcastOperations (operations, wif) {
  const tx = new Transaction()
  for (const [name, body] of operations) await tx.addOperation(name, body)
  tx.sign(PrivateKey.from(wif))
  return tx.broadcast()
}

async function broadcastPost (post, wif) {
  return broadcastOperations(buildOperations(post), wif)
}

async function waitForContent (permlink, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const found = await existingPost(permlink)
    if (found) return found
    await sleep(2_000)
  }
  return null
}

async function waitForBody (permlink, predicate, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const found = await existingPost(permlink)
    if (found && predicate(found)) return found
    await sleep(2_000)
  }
  return null
}

async function getPostInfo (permlink) {
  try {
    return await rpc('bridge.get_post', { author: ACCOUNT, permlink })
  } catch (error) {
    if (/does not exist/i.test(error.message)) return null
    throw error
  }
}

async function isReblogged (permlink) {
  const info = await getPostInfo(permlink)
  return Boolean(info && Array.isArray(info.reblogged_by) && info.reblogged_by.includes(ACCOUNT))
}

function loadPostingKey () {
  const wifFile = String(process.env.HIVE_POSTING_WIF_FILE || '').trim()
  const wif = String(process.env.HIVE_POSTING_WIF || '').trim() ||
    (wifFile ? readFileSync(resolve(wifFile), 'utf8').trim() : '')
  assert(wif, 'Set HIVE_POSTING_WIF or HIVE_POSTING_WIF_FILE for --broadcast or --reblog; do not pass the key as a CLI argument')
  return wif
}

function publishedDate (post) {
  return /^\d{4}-\d{2}-\d{2}$/.test(post.slug) ? post.slug : new Date().toISOString().slice(0, 10)
}

async function main () {
  const only = arg('--only')
  const broadcast = has('--broadcast')
  const reblogOnly = has('--reblog')
  const replace = has('--replace')
  const selected = discoverPosts(only)
  assert(selected.length, `No prepared post matches --only ${only}`)

  const posts = selected.map(readPost)

  if (has('--edit')) {
    const bodyFile = arg('--body')
    const insertAfter = arg('--insert-after')
    const insertText = arg('--insert')
    const replaceOld = arg('--replace-old')
    const replaceNew = arg('--replace-new')
    const dryRun = !has('--broadcast')
    console.log(`Editing existing posts for @${ACCOUNT}`)
    console.log(`Mode: ${dryRun ? 'EDIT dry run' : 'EDIT BROADCAST'}`)
    for (const post of posts) console.log(`  ${post.permlink} — ${post.title}`)

    let wif = ''
    if (!dryRun) {
      wif = loadPostingKey()
      const { publicKey } = await verifyPostingKey(wif)
      console.log(`\nPosting key verified for @${ACCOUNT} (${publicKey})`)
    } else {
      console.log('\nDry run: no key needed, no broadcast.')
    }

    for (const post of posts) {
      const found = await existingPost(post.permlink)
      assert(found, `@${ACCOUNT}/${post.permlink} does not exist; cannot edit`)
      assert(found.author === ACCOUNT, `@${found.author}/${post.permlink} is not owned by @${ACCOUNT}`)

      let body
      if (bodyFile) {
        body = readFileSync(resolve(bodyFile), 'utf8').trimEnd()
      } else if (insertAfter && insertText) {
        const anchor = String(insertAfter)
        const index = found.body.indexOf(anchor)
        assert(index !== -1, `Anchor not found in the live body: ${anchor}`)
        assert(found.body.indexOf(anchor, index + anchor.length) === -1, 'Anchor is not unique in the live body')
        const insertAt = index + anchor.length
        body = found.body.slice(0, insertAt) + '\n\n' + insertText + found.body.slice(insertAt)
      } else if (replaceOld && replaceNew) {
        const oldText = String(replaceOld)
        const newText = String(replaceNew)
        const index = found.body.indexOf(oldText)
        assert(index !== -1, `Text not found in the live body: ${oldText}`)
        assert(found.body.indexOf(oldText, index + oldText.length) === -1, 'Text is not unique in the live body')
        body = found.body.slice(0, index) + newText + found.body.slice(index + oldText.length)
      } else {
        throw new Error('Edit mode needs --body <file>, --insert-after "<anchor>" --insert "<text>", or --replace-old "<old>" --replace-new "<new>"')
      }

      // Never lose a live image (the Grok header image, screenshots, or any
      // manual addition) when editing. The metadata is preserved verbatim too,
      // with one exception: a missing ai_tools declaration is added so an edit
      // cannot quietly leave the post undeclared.
      const liveImages = [...found.body.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)].map(match => match[1])
      for (const url of liveImages) {
        assert(body.includes(url), `Refusing to edit: the live image would be removed: ${url}`)
      }
      assert(bytes(body) <= MAX_BODY_BYTES, `Edited body is ${bytes(body)} bytes, over the Hive limit`)
      if (!AI_USAGE_MARKER.test(body)) {
        body = `${body.trimEnd()}\n\n${AI_USAGE_LINE}`
        assert(bytes(body) <= MAX_BODY_BYTES, `Edited body with the AI usage line is ${bytes(body)} bytes, over the Hive limit`)
        console.log(`  + ${post.permlink}: appended the missing "**AI usage:**" line`)
      }

      const liveMetadata = found.json_metadata || JSON.stringify(buildMetadata(post))
      let jsonMetadata = liveMetadata
      try {
        const parsed = JSON.parse(liveMetadata)
        if (!parsed.ai_tools && post.aiTools.length) {
          parsed.ai_tools = buildMetadata(post).ai_tools
          jsonMetadata = JSON.stringify(parsed)
        }
      } catch {
        // Keep unparseable metadata verbatim rather than replacing a manual edit.
        ignoreError()
      }

      const operation = ['comment', {
        parent_author: found.parent_author || '',
        parent_permlink: found.parent_permlink || post.tags[0],
        author: ACCOUNT,
        permlink: post.permlink,
        title: found.title || post.title,
        body,
        json_metadata: jsonMetadata
      }]

      if (dryRun) {
        console.log(`  would edit ${post.permlink} (${bytes(body)} bytes; ${liveImages.length} live image(s) preserved)`)
        if (replaceOld) console.log(`    replace: ${replaceOld} -> ${replaceNew}`)
        else if (insertText) console.log(`    insert: ${insertText}`)
        continue
      }

      process.stdout.write(`  editing ${post.permlink} … `)
      const result = await broadcastOperations([operation], wif)
      console.log('ok')
      console.log(`    tx ${result && (result.tx_id || result.txId) ? (result.tx_id || result.txId) : '(no tx id returned)'}`)
      const updated = await waitForBody(post.permlink, item => {
        if (bodyFile) return item.body.trim() === body.trim()
        if (replaceOld) return item.body.includes(replaceNew) && !item.body.includes(replaceOld) &&
          liveImages.every(url => item.body.includes(url))
        return (!insertText || item.body.includes(insertText)) &&
          liveImages.every(url => item.body.includes(url))
      })
      if (updated) {
        console.log(`    live images preserved: ${liveImages.every(url => updated.body.includes(url)) ? 'yes' : 'NO'}`)
        if (replaceOld) console.log(`    replacement present: ${updated.body.includes(replaceNew) && !updated.body.includes(replaceOld) ? 'yes' : 'NO'}`)
        else if (insertText) console.log(`    inserted text present: ${updated.body.includes(insertText) ? 'yes' : 'NO'}`)
        console.log(`    updated: ${updated.last_update || updated.created}`)
        console.log(`    https://banksia.io/@${ACCOUNT}/${post.permlink}`)
      } else {
        console.log('    broadcast accepted; the API has not indexed the edit yet')
      }
    }
    return
  }

  if (reblogOnly) {
    console.log(`Reblog backfill for @${ACCOUNT}`)
    console.log('Mode: REBLOG')
    for (const post of posts) console.log(`  ${post.permlink} — ${post.title}`)

    const wif = loadPostingKey()
    const { publicKey } = await verifyPostingKey(wif)
    console.log(`\nPosting key verified for @${ACCOUNT} (${publicKey})`)

    for (const post of posts) {
      const found = await existingPost(post.permlink)
      assert(found, `@${ACCOUNT}/${post.permlink} does not exist; cannot reblog`)
      if (await isReblogged(post.permlink)) {
        console.log(`  ${post.permlink}: already reblogged, skipping`)
        continue
      }
      process.stdout.write(`  reblogging ${post.permlink} … `)
      const result = await broadcastOperations([reblogOperation(post.permlink)], wif)
      console.log('ok')
      console.log(`    tx ${result && (result.tx_id || result.txId) ? (result.tx_id || result.txId) : '(no tx id returned)'}`)
      await sleep(2_000)
      const info = await getPostInfo(post.permlink)
      const by = info && info.reblogged_by
      console.log(`    reblogged_by: ${Array.isArray(by) && by.length ? by.join(', ') : 'not indexed yet'}`)
    }

    console.log('\nRecord the published URLs:')
    for (const post of posts) {
      const type = post.slug.startsWith('tour-') ? 'tour' : 'devlog'
      console.log(`  node scripts/devlog.mjs record --slug ${post.slug} --url https://banksia.io/@${ACCOUNT}/${post.permlink} --type ${type} --account ${ACCOUNT} --date ${publishedDate(post)} --title "${post.title}"`)
    }
    return
  }

  for (const post of posts) {
    const report = check({
      file: post.file,
      slug: post.slug,
      type: post.type,
      description: post.description,
      strict: true
    })
    assert(report.ok, `${post.permlink}: check --strict failed; fix the errors above before publishing`)
    validatePost(post)
  }

  console.log(`Prepared posts for @${ACCOUNT}`)
  console.log(`Mode: ${broadcast ? 'BROADCAST' : 'dry run'}`)
  for (const post of posts) printPost(post)

  const existing = []
  for (const post of posts) {
    const found = await existingPost(post.permlink)
    if (found) existing.push({ post, found })
  }
  if (existing.length) {
    console.log('\nExisting permlinks:')
    for (const { post, found } of existing) {
      console.log(`  ${post.permlink} — already exists (${found.title}, created ${found.created})`)
    }
    if (broadcast && !replace) {
      throw new Error('Refusing to overwrite an existing permlink. Re-run with --replace only if you mean to edit it.')
    }
  }

  console.log('\nChecking images…')
  for (const post of posts) {
    await checkImages(post)
    console.log(`  ✓ ${post.permlink}: ${post.images.length} image(s) reachable`)
  }

  if (!broadcast) {
    console.log('\nDry run only. Set HIVE_POSTING_WIF, or point HIVE_POSTING_WIF_FILE at a private 600-mode file, review the output, then run with --broadcast.')
    console.log('After --broadcast, docs/devlog-posts.json is recorded automatically.')
    return
  }

  const wif = loadPostingKey()
  const { publicKey } = await verifyPostingKey(wif)
  console.log(`\nPosting key verified for @${ACCOUNT} (${publicKey})`)

  for (const post of posts) {
    const found = await existingPost(post.permlink)
    if (found && !replace) throw new Error(`@${ACCOUNT}/${post.permlink} already exists; refusing to overwrite`)
    await waitForRootSlot()
    process.stdout.write(`  broadcasting ${post.permlink} … `)
    const result = await broadcastPost(post, wif)
    console.log('ok')
    console.log(`    tx ${result && (result.tx_id || result.txId) ? (result.tx_id || result.txId) : '(no tx id returned)'}`)
    const onChain = await waitForContent(post.permlink)
    if (onChain) {
      console.log(`    https://banksia.io/@${ACCOUNT}/${post.permlink}`)
      console.log(`    on chain: "${onChain.title}" ${onChain.created}`)
    } else {
      console.log('    broadcast accepted; the API has not indexed the post yet')
    }
    if (shouldReblog(post)) console.log('    reblog included in the same transaction')
    recordPublishedPost({
      slug: post.slug,
      url: `https://banksia.io/@${ACCOUNT}/${post.permlink}`,
      type: post.type,
      account: ACCOUNT,
      date: publishedDate(post),
      title: post.title
    })
  }
}

main().catch(error => {
  console.error(`\nError: ${error && error.message ? error.message : error}`)
  process.exit(1)
})
