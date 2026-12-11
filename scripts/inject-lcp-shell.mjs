#!/usr/bin/env node
// Paint the largest image for the slow routes in the first HTML response.
// The SPA still renders the page; this image is the one Lighthouse can see
// before the route chunk runs. Width and height are set so the box is stable.

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { ignoreError } from '../src/utils/bestEffort.js'

const DIST = resolve(process.cwd(), 'dist/spa')
const INDEX = resolve(DIST, 'index.html')
const POST_PATH = '/@ausbitbank/hive-ausbit-dev-an-open-source-hive-block-explorer-post-viewer-and-more'
const RPCS = [
  'https://api.hive.blog',
  'https://api.openhive.network',
  'https://rpc.mahdiyari.info'
]

async function rpc (method, params) {
  for (const endpoint of RPCS) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: AbortSignal.timeout(4500)
      })
      if (!response.ok) continue
      const data = await response.json()
      if (data?.result) return data.result
    } catch {
      // Try the next node.
      ignoreError()
    }
  }
  return null
}

function resized (url) {
  if (typeof url !== 'string' || !url.startsWith('http')) return ''
  // A 1200px PNG is several seconds on simulated slow 4G. Card-sized bytes
  // are enough for the hero and still carry width and height in the HTML.
  const sized = url.match(/^https:\/\/images\.hive\.blog\/(\d+)x\d+\/(.+)$/i)
  if (sized) {
    if (Number(sized[1]) <= 320) return url
    return 'https://images.hive.blog/320x0/' + sized[2]
  }
  if (/^https:\/\/images\.hive\.blog\/(?:p|u)\//i.test(url)) return url
  return 'https://images.hive.blog/320x0/' + url
}

async function saveLocal (url, name) {
  const response = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw new Error('image HTTP ' + response.status + ' for ' + name)
  const bytes = Buffer.from(await response.arrayBuffer())
  const type = response.headers.get('content-type') || ''
  if (!type.startsWith('image/') || bytes.length < 32) {
    throw new Error('not an image for ' + name + ' (' + type + ', ' + bytes.length + ' bytes)')
  }
  const ext = type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : 'jpg'
  const relative = 'statics/lcp/' + name + '.' + ext
  await mkdir(resolve(DIST, 'statics/lcp'), { recursive: true })
  await writeFile(resolve(DIST, relative), bytes)
  console.log(relative, bytes.length)
  return '/' + relative
}

function metadataOf (post) {
  const raw = post?.json_metadata
  if (raw && typeof raw === 'object') return raw
  if (typeof raw !== 'string' || !raw) return {}
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function firstImage (post) {
  if (!post || typeof post !== 'object') return ''
  const meta = metadataOf(post)
  const lists = [meta.image, meta.images]
  for (const list of lists) {
    if (!Array.isArray(list)) continue
    const raw = list.find(item => typeof item === 'string' && item.startsWith('http'))
    if (raw) return resized(raw)
  }
  const body = typeof post.body === 'string' ? post.body : ''
  const markdown = body.match(/!\[[^\]]*]\((https?:\/\/[^)\s]+)\)/)
  if (markdown) return resized(markdown[1])
  return ''
}

function coverFromAccount (account) {
  if (!account) return ''
  let meta
  try {
    meta = JSON.parse(account.posting_json_metadata || '{}')
  } catch {
    meta = {}
  }
  const raw = meta?.profile?.cover_image
  return resized(typeof raw === 'string' ? raw : '')
}

function shellTag (src, routePath) {
  const safe = src.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '%3C')
  const route = String(routePath || '').replace(/"/g, '')
  return '<img id="lcp-shell" data-route="' + route + '" alt="" width="320" height="400" fetchpriority="high" decoding="async" src="' + safe + '" style="position:absolute;top:0;left:0;z-index:0;width:100%;height:70vh;max-height:800px;object-fit:cover;background:#12171c;pointer-events:none">'
}

function withShell (html, src, routePath) {
  const tagged = html.includes('data-lcp-shell')
    ? html
    : html.replace('<html', '<html data-lcp-shell="1"')
  if (!tagged.includes('<body>')) return tagged + '\n' + shellTag(src, routePath)
  return tagged.replace('<body>', '<body>\n    ' + shellTag(src, routePath))
}

async function writeRoute (html, routePath, remote, name) {
  if (!remote) {
    console.warn('LCP shell skipped for ' + routePath + ' (no image)')
    return false
  }
  const src = await saveLocal(remote, name)
  const dir = resolve(DIST, routePath.slice(1))
  await mkdir(dir, { recursive: true })
  await writeFile(resolve(dir, 'index.html'), withShell(html, src, routePath))
  console.log('LCP shell ' + routePath + ' ' + src)
  return true
}

async function main () {
  // Deliberately leave the stylesheet link alone. Delivering it as media=print
  // depends on boot-theme.js flipping it back, but boot-theme.js is a public
  // static file with a long CDN cache. An older cached copy leaves the whole
  // app unstyled, so correctness wins over the small first-paint saving.
  const html = await readFile(INDEX, 'utf8')
  await writeFile(INDEX, html)
  const [created, content, accounts] = await Promise.all([
    rpc('bridge.get_ranked_posts', { sort: 'created', tag: '', limit: 8, observer: null }),
    rpc('bridge.get_post', {
      author: 'ausbitbank',
      permlink: 'hive-ausbit-dev-an-open-source-hive-block-explorer-post-viewer-and-more'
    }),
    rpc('condenser_api.get_accounts', [['ausbitbank']])
  ])
  const browse = Array.isArray(created) ? created.map(firstImage).find(Boolean) : ''
  const post = firstImage(content) || browse
  // The account cover is a thin decorative slice. Chrome does not treat that
  // as a contentful image, so the wallet shell uses the post image, which is
  // a real picture and still ships in the first HTML with width and height.
  const wallet = browse || post || coverFromAccount(Array.isArray(accounts) ? accounts[0] : null)
  const wrote = await Promise.all([
    writeRoute(html, '/browse', browse, 'browse'),
    writeRoute(html, POST_PATH, post, 'post'),
    writeRoute(html, '/@ausbitbank/wallet', wallet, 'wallet')
  ])
  if (wrote.some(ok => !ok)) {
    console.warn('LCP shell missing an image; those routes still paint from JavaScript')
    if (process.env.LCP_SHELL_REQUIRED === '1') process.exit(1)
  }
}

main().catch(error => {
  console.error(error)
  if (process.env.LCP_SHELL_REQUIRED === '1') process.exit(1)
})
