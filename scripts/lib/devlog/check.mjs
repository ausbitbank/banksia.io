import { BOT_PRAISE_RE, DESCRIPTION_MAX, DISCORD_URL, EDITORIAL, HIVE_MAX_BODY_BYTES, HIVE_WARN_BODY_BYTES, POLL_SECTION_TITLE, WORK_DIR } from './config.mjs'
import { localImagePath } from './assets.mjs'
import {
  exists,
  fileSize,
  formatBytes,
  pngSize,
  readJson,
  readText,
  rootPath,
  slugify,
  truncate
} from './util.mjs'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { ignoreError } from '../../../src/utils/bestEffort.js'

function resolveImagePath (url, postPath) {
  const fromUrl = localImagePath(url)
  if (fromUrl) return fromUrl
  if (/^https?:\/\//.test(url)) return ''
  if (url.startsWith('/')) return url.slice(1)
  return resolve(dirname(rootPath(postPath)), url).replace(rootPath('.') + '/', '')
}

function sectionText (text, name) {
  const regex = new RegExp(`^##\\s+${name}.*$`, 'im')
  const match = regex.exec(text)
  if (!match) return ''
  const rest = text.slice(match.index + match[0].length)
  const end = rest.search(/^##\s+/m)
  return rest.slice(0, end === -1 ? rest.length : end)
}

export function check (args) {
  const postPath = args.file || args._[0]
  if (!postPath) throw new Error('Pass a markdown file, e.g. node scripts/devlog.mjs check docs/blog/2026-11-20.md')
  if (!exists(postPath)) throw new Error(`No such file: ${postPath}`)
  const text = readText(postPath)
  const bytes = Buffer.byteLength(text)
  const maxBytes = Number(args['max-bytes'] || HIVE_MAX_BODY_BYTES)
  const warnBytes = Number(args['warn-bytes'] || HIVE_WARN_BODY_BYTES)
  const strict = Boolean(args.strict)
  const errors = []
  const warnings = []
  const slug = slugify(postPath.split('/').pop().replace(/\.md$/, ''))
  const context = readJson(`${WORK_DIR}/${slug}/context.json`, null)
  let meta
  if (args.meta) meta = readJson(args.meta)
  else meta = readJson(`${WORK_DIR}/${slug}/meta.json`, null)

  if (bytes > maxBytes) errors.push(`Body is ${bytes} bytes, over the ${maxBytes}-byte Hive limit.`)
  else if (bytes > warnBytes) warnings.push(`Body is ${bytes} bytes; ${formatBytes(maxBytes - bytes)} of headroom left.`)

  const h1 = [...text.matchAll(/^#\s+(.+)$/gm)]
  if (h1.length !== 1) warnings.push(`Expected exactly one H1, found ${h1.length}.`)
  if (h1[0] && h1[0][1].length > 255) errors.push('Title is longer than 255 characters.')
  if (h1[0] && /\b\d{2,}\s+commits?\b/i.test(h1[0][1])) {
    warnings.push('Title leads with a commit count. Prefer the user-visible outcome; put the count in the subtitle or intro.')
  }

  const type = args.type || meta?.type || 'devlog'
  const limits = EDITORIAL[type]
  if (!limits) errors.push(`Unknown post type "${type}". Use devlog or tour.`)
  const editorial = limits || EDITORIAL.devlog
  const words = text.split(/\s+/).filter(Boolean).length
  if (words > editorial.maxWords) {
    warnings.push(`${words} words is over the ${editorial.maxWords}-word ${type} budget; split detail into a feature tour.`)
  } else if (words < editorial.minWords) {
    warnings.push(`${words} words is under the ${editorial.minWords}-word ${type} floor; is the post missing a section?`)
  }
  const h2Count = (text.match(/^##\s+/gm) || []).length
  if (h2Count > editorial.maxH2) {
    warnings.push(`${h2Count} H2 sections is over the ${editorial.maxH2}-section ${type} budget. Group or split the post.`)
  }
  const longParagraphs = text
    .split(/\n\s*\n/)
    .map(paragraph => paragraph.trim())
    .filter(paragraph => paragraph && !/^(#|!\[|\||>|<|`|[-*]\s|\d+\.\s)/.test(paragraph))
    .map(paragraph => ({ paragraph, words: paragraph.split(/\s+/).filter(Boolean).length }))
    .filter(item => item.words > 110)
  for (const item of longParagraphs.slice(0, 3)) {
    warnings.push(`Paragraph is ${item.words} words; shorten it to one idea: "${truncate(item.paragraph, 90)}"`)
  }
  for (const match of text.matchAll(/\*\*Under the hood:\*\*\s*([^\n]+)/gi)) {
    const count = [...match[1].matchAll(/\[[^\]]+\]\([^)]+\)/g)].length
    if (count > editorial.maxUnderTheHoodLinks) {
      warnings.push(`One "Under the hood" line carries ${count} links; keep at most ${editorial.maxUnderTheHoodLinks} and move the rest to the workstream.`)
    }
  }
  if (type === 'devlog' && !/\*\*Try it:\*\*/i.test(text)) {
    warnings.push('No "**Try it:**" line. Give the reader a route or click path.')
  }
  if (type === 'tour' && !/How to get there/i.test(text)) {
    warnings.push('No "How to get there" block. A tour needs a first click.')
  }
  if (!/\*\*AI usage:\*\*/i.test(text)) {
    const message = 'No "**AI usage:**" disclosure. Say how AI helped; publishing also requires json_metadata.ai_tools.'
    if (strict) errors.push(message)
    else warnings.push(message)
  }

  const videoMatch = text.match(/\[!\[([^\]]+)\]\(([^)\s]+)\)\]\(([^)\s]+\.(?:mp4|webm)(?:[?#][^)]*)?)\)/i)
  if (type === 'devlog') {
    if (!videoMatch) {
      const message = 'No hero video link. Open every range devlog with the 30-second recap video: [![alt](poster)](video.mp4).'
      if (strict) errors.push(message)
      else warnings.push(message)
    } else {
      if (!videoMatch[1].trim()) errors.push(`Hero video has no alt text: ${truncate(videoMatch[3], 100)}`)
      if (!/^https?:\/\//.test(videoMatch[3])) warnings.push('Hero video is not a public URL.')
    }
  }

  const images = [...text.matchAll(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)]
    .map(match => ({ alt: match[1].trim(), url: match[2].trim() }))
  let imageBytes = 0
  const missingImages = []
  for (const image of images) {
    if (!image.alt) errors.push(`Image has no alt text: ${truncate(image.url, 100)}`)
    const local = resolveImagePath(image.url, postPath)
    if (!local) {
      warnings.push(`Remote image cannot be checked locally: ${truncate(image.url, 120)}`)
      continue
    }
    if (!exists(local)) {
      missingImages.push(local)
      errors.push(`Missing image: ${local}`)
      continue
    }
    const size = fileSize(local)
    imageBytes += size
    try {
      const buffer = readFileSync(rootPath(local))
      const dimensions = pngSize(buffer)
      if (dimensions && (dimensions.width > 2000 || dimensions.height > 2000)) {
        warnings.push(`Large image dimensions: ${local} (${dimensions.width}×${dimensions.height})`)
      }
    } catch { ignoreError() }
    if (!/^https?:\/\//.test(image.url)) warnings.push(`Image is not a public URL: ${local}`)
  }
  if (imageBytes > 6 * 1024 * 1024) warnings.push(`Images total ${formatBytes(imageBytes)}; consider re-cropping or optimising.`)
  if (!images.length) warnings.push('No images found.')

  const links = [...text.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)].map(match => ({ label: match[1], url: match[2] }))
  for (const link of links) {
    if (link.url.includes('/docs/workstreams/')) {
      const path = link.url.split('/docs/workstreams/')[1]?.split(/[?#]/)[0]
      if (path && !exists(`docs/workstreams/${path}`)) errors.push(`Missing workstream doc: docs/workstreams/${path}`)
    }
  }

  const placeholders = [...text.matchAll(/<!--\s*DEVLOG:[\s\S]*?-->/g)]
  if (placeholders.length) {
    const message = `${placeholders.length} editor placeholder(s) left in the draft.`
    if (strict) errors.push(message)
    else warnings.push(message)
  }
  for (const token of ['_Write the user-visible change', 'TODO']) {
    if (text.includes(token)) {
      const message = `Placeholder text remains: "${token}"`
      if (strict) errors.push(message)
      else warnings.push(message)
    }
  }

  if (args.type && meta?.type && args.type !== meta.type) {
    warnings.push(`Meta says "${meta.type}" but check used "${args.type}".`)
  }
  const description = args.description || meta?.description || ''
  if (description) {
    if (description.length > DESCRIPTION_MAX) errors.push(`Description is ${description.length}/${DESCRIPTION_MAX} characters.`)
    else console.log(`Description: ${description.length}/${DESCRIPTION_MAX} — ${description}`)
  } else {
    warnings.push('No 120-character description supplied (pass --description or --meta).')
  }
  if (meta?.tags && meta.tags.length > 5) errors.push('More than five Hive tags.')

  const tags = meta?.tags || (args.tags ? String(args.tags).split(',').map(tag => tag.trim()) : [])
  if (tags.length && tags.some(tag => !/^[a-z0-9-]+$/.test(tag))) warnings.push('Tags should be lowercase letters, numbers and hyphens.')

  if (type === 'devlog') {
    const praise = sectionText(text, 'Thanks') || sectionText(text, 'The long tail')
    const people = (context?.contributors || []).filter(item => item.issues?.length || item.prs?.length || item.comments?.length || item.reviews?.length)
    if (!/@[a-z0-9.-]+/i.test(praise) && (people.length || !context)) {
      warnings.push('No contributor handles found in the thanks section. Did you thank the issue reporters?')
    }
    if (BOT_PRAISE_RE.test(praise)) {
      const message = 'Do not thank GitHub bots or automation in the thanks section; credit people.'
      if (strict) errors.push(message)
      else warnings.push(message)
    }

    const headings = [...text.matchAll(/^##\s+(.+)$/gm)]
    const lastHeading = headings.length ? headings[headings.length - 1][1].trim() : ''
    if (!/poll/i.test(lastHeading)) {
      const message = `No "${POLL_SECTION_TITLE}" section. Finish every range devlog with a relevant poll prompt.`
      if (strict) errors.push(message)
      else warnings.push(message)
    } else {
      const poll = sectionText(text, POLL_SECTION_TITLE)
      if (!/\?/.test(poll)) warnings.push('The poll section has no question ending in "?".')
      if (!poll.includes(DISCORD_URL)) {
        const message = `The post does not end with the Banksia Discord invite (${DISCORD_URL}).`
        if (strict) errors.push(message)
        else warnings.push(message)
      }
    }
  }

  const report = {
    file: postPath,
    type,
    bytes,
    words,
    maxBytes,
    headroom: maxBytes - bytes,
    images: images.length,
    imageBytes,
    heroVideo: videoMatch ? videoMatch[3] : '',
    headings: h1.length,
    h2: h2Count,
    descriptionLength: description.length,
    errors,
    warnings,
    ok: errors.length === 0
  }

  console.log('')
  console.log(`Devlog check: ${postPath} (${type})`)
  console.log(`  body      ${bytes.toLocaleString()} / ${maxBytes.toLocaleString()} bytes (${formatBytes(maxBytes - bytes)} headroom)`)
  console.log(`  length    ${words} words (budget ${editorial.minWords}–${editorial.maxWords})`)
  console.log(`  images    ${images.length} (${formatBytes(imageBytes)})`)
  console.log(`  hero video ${report.heroVideo || '(none)'}`)
  console.log(`  headings  ${h1.length} H1, ${h2Count} H2 (budget ${editorial.maxH2})`)
  if (description) console.log(`  preview   ${description.length}/${DESCRIPTION_MAX} chars`)
  console.log('')
  for (const warning of warnings) console.log(`  ⚠ ${warning}`)
  for (const error of errors) console.log(`  ✗ ${error}`)
  if (!warnings.length && !errors.length) console.log('  ✓ clean')
  if (errors.length) process.exitCode = 1
  return report
}
