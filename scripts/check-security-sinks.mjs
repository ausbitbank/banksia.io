#!/usr/bin/env node
// Static guardrails for the HTML/XSS boundary.
//
// The allowed lists are deliberately small. If a new component needs raw HTML,
// it must be reviewed and added here next to a sanitizer call; otherwise CI
// fails. This is intentionally a source check, not a unit test: it protects the
// shape of the codebase rather than a runtime behaviour.

import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

const root = process.cwd()
const srcDir = join(root, 'src')

const V_HTML_ALLOW = new Set([
  'src/components/Render.vue',
  'src/components/CommunityHeader.vue',
  'src/pages/blog/BlogHome.vue',
  'src/components/offline/OfflineReader.vue'
])

// Files that legitimately write HTML. `render.vue` and `visualMarkdown.js`
// operate on detached DOMParser documents; `RecoveryCardCard.vue` writes an
// escaped standalone document to a blank popup; `TradingViewWidget.vue` only
// clears its host; `postImport.js` parses an inert import document.
const HTML_WRITE_ALLOW = new Set([
  'src/components/Render.vue',
  'src/components/TradingViewWidget.vue',
  'src/components/recovery/RecoveryCardCard.vue',
  'src/services/post/postImport.js',
  'src/utils/visualMarkdown.js'
])

const errors = []
const normalize = path => relative(root, path).split(sep).join('/')

function inspect (path) {
  const rel = normalize(path)
  const text = readFileSync(path, 'utf8')
  const lines = text.split('\n')

  lines.forEach((line, index) => {
    const at = rel + ':' + (index + 1)
    // Comments often name the sink they are warning about; only inspect code.
    const trimmed = line.trim()
    if (trimmed.startsWith('//') || trimmed.startsWith('*') || trimmed.startsWith('/*')) return
    if (/\bv-html\b/.test(line) && !V_HTML_ALLOW.has(rel)) {
      errors.push(at + ' uses v-html outside the reviewed allowlist')
    }
    if (/\b(?:innerHTML|outerHTML)\s*=|\binsertAdjacentHTML\s*\(/.test(line) && !HTML_WRITE_ALLOW.has(rel)) {
      errors.push(at + ' writes HTML outside the reviewed allowlist')
    }
    if (/\bdocument\.write\s*\(/.test(line) && !HTML_WRITE_ALLOW.has(rel)) {
      errors.push(at + ' calls document.write outside the reviewed allowlist')
    }
    if (/\beval\s*\(|\bnew\s+Function\s*\(/.test(line)) {
      errors.push(at + ' evaluates dynamic code')
    }
    if (/dangerouslyUseHTMLString/.test(line)) {
      errors.push(at + ' uses Quasar dangerouslyUseHTMLString')
    }
    if (/\b(?:href|src)\s*=\s*["']\s*javascript:/i.test(line)) {
      errors.push(at + ' contains a literal javascript: URL')
    }
  })

  // Every new-tab anchor must keep the opener isolated. Match whole tags so a
  // multi-line attribute list is handled.
  for (const match of text.matchAll(/<a\b[\s\S]*?>/gi)) {
    const tag = match[0]
    if (!/\btarget\s*=\s*["']_blank["']/.test(tag)) continue
    if (/\brel\s*=\s*["'][^"']*noopener/i.test(tag)) continue
    const line = text.slice(0, match.index).split('\n').length
    errors.push(rel + ':' + line + ' opens a new tab without rel="noopener"')
  }
}

function walk (dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      walk(path)
    } else if (/\.(?:js|mjs|vue)$/.test(entry.name)) {
      inspect(path)
    }
  }
}

walk(srcDir)

if (errors.length) {
  console.error('security sink check failed:')
  for (const error of errors) console.error('  ' + error)
  process.exit(1)
}

console.log('security sink check passed')
