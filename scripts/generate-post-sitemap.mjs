#!/usr/bin/env node
// Write a small recent-posts sitemap for crawler discovery.
//
// Build-time only. A Hive outage writes a valid empty urlset and exits 0, so a
// deployment never depends on a live RPC read.

import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { buildPostSitemap, POST_SITEMAP_FILE, POST_SITEMAP_LIMIT } from './lib/post-sitemap.mjs'

const API = 'https://api.hive.blog'
const OUT = resolve(process.cwd(), 'dist/spa', POST_SITEMAP_FILE)
const TIMEOUT_MS = 8000

async function fetchRecentPosts () {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetch(API, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'bridge.get_ranked_posts',
        params: {
          sort: 'created',
          tag: '',
          limit: POST_SITEMAP_LIMIT,
          observer: null
        }
      }),
      signal: controller.signal
    })
    if (!response.ok) throw new Error('HTTP ' + response.status)
    const data = await response.json()
    return Array.isArray(data.result) ? data.result : []
  } finally {
    clearTimeout(timer)
  }
}

async function main () {
  let posts = []
  try {
    posts = await fetchRecentPosts()
  } catch (error) {
    console.warn('Recent-post sitemap: writing an empty sitemap:', error.message)
  }
  const xml = buildPostSitemap({ posts })
  await mkdir(resolve(process.cwd(), 'dist/spa'), { recursive: true })
  await writeFile(OUT, xml, 'utf8')
  const count = (xml.match(/<loc>/g) || []).length
  console.log('Recent-post sitemap written', OUT, '(' + count + ' posts)')
}

main().catch(error => {
  console.error('Recent-post sitemap generation failed:', error)
  process.exitCode = 1
})
