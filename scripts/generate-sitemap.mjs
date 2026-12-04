#!/usr/bin/env node
// Write a sitemap for the static, indexable app routes.
//
// Build-time only: no network access and no dependency on the running app.
// Defaults to dist/spa/sitemap.xml; pass --out=<path> to write elsewhere (for
// example public/sitemap.xml for the static source copy).

import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { buildSitemap } from './lib/sitemap.mjs'

const OUT_FLAG = '--out='
const DEFAULT_OUT = 'dist/spa/sitemap.xml'

function outputPath (argv) {
  const match = argv.find(arg => arg.startsWith(OUT_FLAG))
  return resolve(process.cwd(), match ? match.slice(OUT_FLAG.length) : DEFAULT_OUT)
}

async function main () {
  const file = outputPath(process.argv.slice(2))
  const lastmod = new Date().toISOString().slice(0, 10)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, buildSitemap({ lastmod }), 'utf8')
  console.log('Sitemap written', file)
}

main().catch(error => {
  console.error('Sitemap generation failed:', error.message)
  process.exitCode = 1
})
