import {
  BOT_PRAISE_RE,
  DESCRIPTION_MAX,
  DISCORD_URL,
  EDITORIAL,
  HIVE_MAX_BODY_BYTES,
  HIVE_WARN_BODY_BYTES,
  POLL_SECTION_LEGACY_TITLES,
  POLL_SECTION_TITLE,
  WORK_DIR
} from './config.mjs'
import { localImagePath } from './assets.mjs'
import { pollProblems } from './poll.mjs'
import { auditCoverage } from './coverage.mjs'
import { findRepeats } from './repeat.mjs'
import { readPublishedPosts } from './history.mjs'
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

function escapeRegex (value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const ROUTE_ASSET_RE = /\.(?:png|jpe?g|gif|webp|svg|ico|css|js|mjs|json|xml|txt|pdf|mp4|webm|zip)$/i

function tokenizeRouteSource (source) {
  const tokens = []
  let index = 0
  while (index < source.length) {
    const char = source[index]
    if (/\s/.test(char)) { index++; continue }
    if (char === "'" || char === '"' || char === '`') {
      const quote = char
      let value = ''
      index++
      while (index < source.length && source[index] !== quote) {
        if (source[index] === '\\') { value += source[index + 1] ?? ''; index += 2; continue }
        value += source[index++]
      }
      index++
      tokens.push({ type: 'string', value })
      continue
    }
    if (/[A-Za-z_$]/.test(char)) {
      let end = index + 1
      while (end < source.length && /[\w$]/.test(source[end])) end++
      tokens.push({ type: 'ident', value: source.slice(index, end) })
      index = end
      continue
    }
    tokens.push({ type: 'punct', value: char })
    index++
  }
  return tokens
}

function routeSegmentRegex (segment) {
  if (segment === '*' || segment.startsWith(':catchAll')) return { regex: '.*', optional: false }
  let core = segment
  const optional = /^:[A-Za-z0-9_]+(?:\([^)]*\))?\?$/.test(core)
  if (optional) core = core.slice(0, -1)
  let regex = ''
  let last = 0
  core.replace(/:([A-Za-z0-9_]+)(?:\(([^)]*)\))?/g, (match, name, custom, offset) => {
    regex += escapeRegex(core.slice(last, offset))
    regex += custom && /\.\*/.test(custom) ? '.*' : '[^/]+'
    last = offset + match.length
    return match
  })
  regex += escapeRegex(core.slice(last))
  return { regex, optional }
}

function routePatternRegex (pattern) {
  if (pattern === '/') return /^\/$/
  let body = pattern.startsWith('/') ? '^' : '^/'
  for (const segment of pattern.split('/').slice(1)) {
    const { regex, optional } = routeSegmentRegex(segment)
    body += optional ? `(?:/${regex})?` : `/${regex}`
  }
  return new RegExp(`${body}$`)
}

function readRouterRoutes () {
  const file = 'src/router/routes.js'
  if (!exists(file)) return []
  const source = readText(file).replace(/^\s*\/\/.*$/gm, '')
  const tokens = tokenizeRouteSource(source)
  const stack = []
  const records = []
  const nearestRoute = () => {
    for (let index = stack.length - 1; index >= 0; index--) {
      if (stack[index].type === 'object' && stack[index].route) return stack[index]
    }
    return null
  }
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]
    const value = token.value
    if (token.type === 'punct' && value === '{') {
      const top = stack[stack.length - 1]
      const route = Boolean(top && top.type === 'array')
      stack.push({
        type: 'object',
        route,
        parentObj: route ? top.parentObj || null : null,
        path: null,
        resolvedPath: '',
        name: '',
        hasComponent: false,
        hasRedirect: false,
        captureRedirect: false,
        redirectPath: '',
        redirectName: ''
      })
      continue
    }
    if (token.type === 'punct' && value === '[') {
      const top = stack[stack.length - 1]
      const isChildren = tokens[index - 2]?.value === 'children' && tokens[index - 1]?.value === ':' && top?.type === 'object'
      stack.push({ type: 'array', parentObj: isChildren ? top : null })
      continue
    }
    if (token.type === 'punct' && value === '}') {
      const popped = stack.pop()
      if (popped?.type === 'object' && popped.route && popped.path !== null) {
        records.push({
          path: popped.resolvedPath || '/',
          redirect: popped.hasRedirect,
          redirectPath: popped.redirectPath,
          redirectName: popped.redirectName,
          name: popped.name
        })
      }
      continue
    }
    if (token.type === 'punct' && value === ']') {
      stack.pop()
      continue
    }
    if (token.type === 'ident' && tokens[index + 1]?.value === ':') {
      const key = value
      const next = tokens[index + 2]
      const current = stack[stack.length - 1]
      if (current?.type === 'object' && current.route) {
        if (key === 'path' && next?.type === 'string') {
          const raw = next.value
          const parentPath = current.parentObj?.resolvedPath || ''
          current.path = raw
          if (raw.startsWith('/')) current.resolvedPath = raw
          else if (raw === '') current.resolvedPath = parentPath || '/'
          else current.resolvedPath = `${parentPath === '/' ? '' : parentPath}/${raw}`
        } else if (key === 'name' && next?.type === 'string') {
          current.name = next.value
        } else if (key === 'component') {
          current.hasComponent = true
        } else if (key === 'redirect') {
          current.hasRedirect = true
          current.captureRedirect = true
          if (next?.type === 'string') current.redirectPath = next.value
        } else if (key === 'meta' || key === 'beforeEnter' || key === 'props') {
          current.captureRedirect = false
        }
      } else if (current?.type === 'object') {
        const owner = nearestRoute()
        if (owner?.captureRedirect) {
          if (key === 'path' && next?.type === 'string' && !owner.redirectPath) owner.redirectPath = next.value
          if (key === 'name' && next?.type === 'string' && !owner.redirectName) owner.redirectName = next.value
        }
      }
    }
  }
  const byName = new Map()
  for (const record of records) {
    if (record.name && !record.redirect) byName.set(record.name, record.path)
  }
  return records.map(record => ({
    ...record,
    canonical: !record.redirect,
    catchAll: /(?:^|\/)(?:\*|:catchAll)/.test(record.path),
    regex: routePatternRegex(record.path),
    redirectTo: record.redirect ? (record.redirectPath || byName.get(record.redirectName) || '') : ''
  }))
}

function normalizeRoutePath (pathname) {
  let value = String(pathname || '').split(/[?#]/)[0] || '/'
  if (!value.startsWith('/')) value = `/${value}`
  if (value.length > 1) value = value.replace(/\/+$/, '')
  return value || '/'
}

function validateTourRoutes (text, metaRoutes, failOrWarn) {
  const records = readRouterRoutes()
  if (!records.length) return
  const canonical = records.filter(route => route.canonical && !route.catchAll)
  const redirects = records.filter(route => route.redirect && !route.catchAll)
  const seen = new Set()
  const checkRoute = (raw, label) => {
    const pathname = normalizeRoutePath(raw)
    if (seen.has(pathname) || ROUTE_ASSET_RE.test(pathname)) return
    seen.add(pathname)
    if (canonical.some(route => route.regex.test(pathname))) return
    const stale = redirects.find(route => route.regex.test(pathname))
    if (stale) {
      failOrWarn(`${label} uses a redirect route "${pathname}"${stale.redirectTo ? `; use "${stale.redirectTo}" instead` : ''}.`)
    } else {
      failOrWarn(`${label} points to unknown route "${pathname}"; update it to match src/router/routes.js.`)
    }
  }
  for (const raw of Array.isArray(metaRoutes) ? metaRoutes : []) {
    if (typeof raw !== 'string') continue
    checkRoute(raw.replace(/\{\{[^}]+\}\}/g, 'sample'), 'Tour meta route')
  }
  for (const match of text.matchAll(/\[[^\]]+\]\((https?:\/\/(?:www\.)?banksia\.io[^)\s]*|\/[^)\s]*)\)/gi)) {
    let raw = match[1]
    if (/^https?:\/\//i.test(raw)) {
      let url
      try { url = new URL(raw) } catch { continue }
      if (!/(^|\.)banksia\.io$/i.test(url.hostname)) continue
      raw = url.pathname
    }
    checkRoute(raw, 'Tour link')
  }
}

function resolveImagePath (url, postPath) {
  const fromUrl = localImagePath(url)
  if (fromUrl) return fromUrl
  if (/^https?:\/\//.test(url)) return ''
  if (url.startsWith('/')) return url.slice(1)
  return resolve(dirname(rootPath(postPath)), url).replace(rootPath('.') + '/', '')
}

function sectionText (text, name) {
  const regex = new RegExp(`^##\\s+${escapeRegex(name)}\\s*#*\\s*$`, 'im')
  const match = regex.exec(text)
  if (!match) return ''
  const rest = text.slice(match.index + match[0].length)
  const end = rest.search(/^##\s+/m)
  return rest.slice(0, end === -1 ? rest.length : end)
}

function pollHeadingFor (heading) {
  const clean = String(heading || '').replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim().toLowerCase()
  return [POLL_SECTION_TITLE, ...POLL_SECTION_LEGACY_TITLES].some(title => title.toLowerCase() === clean)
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
  const failOrWarn = (message, forceError = false) => {
    if (forceError || strict) errors.push(message)
    else warnings.push(message)
  }
  const slug = args.slug || slugify(postPath.split('/').pop().replace(/\.md$/, ''))
  const contextPath = `${WORK_DIR}/${slug}/context.json`
  const context = readJson(contextPath, null)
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
    failOrWarn(`${words} words is over the ${editorial.maxWords}-word ${type} budget; split detail into a feature tour.`)
  } else if (words < editorial.minWords) {
    failOrWarn(`${words} words is under the ${editorial.minWords}-word ${type} floor; is the post missing a section?`)
  }
  const headings = [...text.matchAll(/^##\s+(.+)$/gm)].map(match => match[1].replace(/\s*#+\s*$/, '').trim())
  const h2Count = headings.length
  if (h2Count > editorial.maxH2) {
    failOrWarn(`${h2Count} H2 sections is over the ${editorial.maxH2}-section ${type} budget. Group or split the post.`)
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
      failOrWarn(`One "Under the hood" line carries ${count} links; keep at most ${editorial.maxUnderTheHoodLinks} and move the rest to the workstream.`)
    }
  }
  if (type === 'devlog' && !/\*\*Try it:\*\*/i.test(text)) {
    failOrWarn('No "**Try it:**" line. Give the reader a route or click path.')
  }
  if (type === 'tour' && !/How to get there/i.test(text)) {
    failOrWarn('No "How to get there" block. A tour needs a first click.')
  }
  if (type === 'tour') validateTourRoutes(text, meta?.routes, failOrWarn)
  if (!/\*\*AI usage:\*\*/i.test(text)) {
    failOrWarn('No "**AI usage:**" disclosure. Say how AI helped; publishing also requires json_metadata.ai_tools.')
  }

  const videoMatch = text.match(/\[!\[([^\]]+)\]\(([^)\s]+)\)\]\(([^)\s]+\.(?:mp4|webm)(?:[?#][^)]*)?)\)/i)
  if (type === 'devlog') {
    if (!videoMatch) {
      failOrWarn('No hero video link. Open every range devlog with the 30-second recap video: [![alt](poster)](video.mp4).')
    } else {
      if (!videoMatch[1].trim()) errors.push(`Hero video has no alt text: ${truncate(videoMatch[3], 100)}`)
      if (!/^https?:\/\//.test(videoMatch[3])) warnings.push('Hero video is not a public URL.')
      const localVideo = resolveImagePath(videoMatch[3], postPath)
      if (localVideo && !exists(localVideo)) errors.push(`Missing hero video: ${localVideo}`)
      const posterLocal = videoMatch[2] ? resolveImagePath(videoMatch[2], postPath) : ''
      if (posterLocal && !exists(posterLocal)) errors.push(`Missing hero video poster: ${posterLocal}`)
      const videoIndex = videoMatch.index
      const firstH2 = text.search(/^##\s+/m)
      const shortVersion = text.search(/The short version/i)
      if (firstH2 !== -1 && videoIndex > firstH2) {
        errors.push('Hero video appears after the first section. Put it above "The short version" before any H2.')
      } else if (shortVersion !== -1 && videoIndex > shortVersion) {
        errors.push('Hero video appears below "The short version". Put the recap video at the top, before the summary.')
      }
    }
  }

  const images = [...text.matchAll(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)]
    .map(match => ({ alt: match[1].trim(), url: match[2].trim() }))
  if (images.length > editorial.maxImages) {
    failOrWarn(`${images.length} images is over the ${editorial.maxImages}-image ${type} budget. Split the post or drop screenshots that do not prove the claim.`)
  }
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

  // Per-section image budget catches a post that stacks four screenshots under
  // one heading while still looking fine in the total count.
  if (editorial.maxSectionImages) {
    const chunks = text.split(/^##\s+/m).slice(1)
    for (const chunk of chunks) {
      const heading = chunk.split('\n')[0].replace(/\s*#+\s*$/, '').trim()
      const count = [...chunk.matchAll(/!\[[^\]]*\]\([^)\s]+/g)].length
      if (count > editorial.maxSectionImages) {
        failOrWarn(`Section "${heading}" has ${count} images; keep at most ${editorial.maxSectionImages}.`)
      }
    }
  }

  const links = [...text.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)].map(match => ({ label: match[1], url: match[2] }))
  for (const link of links) {
    if (link.url.includes('/docs/workstreams/')) {
      const path = link.url.split('/docs/workstreams/')[1]?.split(/[?#]/)[0]
      if (path && !exists(`docs/workstreams/${path}`)) errors.push(`Missing workstream doc: docs/workstreams/${path}`)
    }
  }

  const placeholders = [...text.matchAll(/<!--\s*DEVLOG:[\s\S]*?-->/gi)]
  if (placeholders.length) {
    failOrWarn(`${placeholders.length} editor placeholder(s) left in the draft.`)
  }
  const placeholderPatterns = [
    ['scaffold text', /_?write the user-visible change first, then the one detail or number that proves it\.?/i],
    ['TODO', /\btodo\b/i],
    ['TBD', /\btbd\b/i],
    ['FIXME', /\bfixme\b/i],
    ['XXX', /\bxxx\b/i],
    ['placeholder', /\bplaceholder\b/i],
    ['bracketed marker', /\[(?:placeholder|todo|tbd|insert\b[^\]]*)\]/i],
    ['lorem ipsum', /\blorem ipsum\b/i]
  ]
  for (const [label, pattern] of placeholderPatterns) {
    const match = pattern.exec(text)
    if (match) failOrWarn(`Placeholder text remains (${label}): "${truncate(match[0], 80)}"`)
  }

  if (args.type && meta?.type && args.type !== meta.type) {
    warnings.push(`Meta says "${meta.type}" but check used "${args.type}".`)
  }
  const description = args.description || meta?.description || ''
  if (description) {
    if (description.length > DESCRIPTION_MAX) errors.push(`Description is ${description.length}/${DESCRIPTION_MAX} characters.`)
    else console.log(`Description: ${description.length}/${DESCRIPTION_MAX} — ${description}`)
  } else {
    failOrWarn('No 120-character description supplied (pass --description or --meta).')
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
      failOrWarn('Do not thank GitHub bots or automation in the thanks section; credit people.')
    }

    const lastHeading = headings.length ? headings[headings.length - 1] : ''
    if (!pollHeadingFor(lastHeading)) {
      failOrWarn(`No "${POLL_SECTION_TITLE}" section. Finish every devlog with a relevant poll prompt.`)
    } else {
      const pollText = sectionText(text, lastHeading)
      if (!/\?/.test(pollText)) failOrWarn('The poll section has no question ending in "?".')
      if (!pollText.includes(DISCORD_URL)) {
        failOrWarn(`The post does not end with the Banksia Discord invite (${DISCORD_URL}).`)
      }
    }

    const pollPath = `${WORK_DIR}/${slug}/poll.json`
    const storedPoll = readJson(pollPath, null)
    if (!storedPoll) {
      if (context) {
        failOrWarn(`Missing ${pollPath}. Run collect/draft or write the poll definition before publishing.`)
      }
    } else {
      for (const problem of pollProblems(storedPoll)) errors.push(`poll.json: ${problem}`)
      const pollText = sectionText(text, lastHeading)
      if (storedPoll.question && pollText && !pollText.includes(storedPoll.question)) {
        failOrWarn('poll.json question does not match the poll section in the post.')
      }
    }
  }

  let coverage = null
  if (context) {
    const rawSkip = args.skip
    const skip = Array.isArray(rawSkip) ? rawSkip : rawSkip ? String(rawSkip).split(',').map(value => value.trim()).filter(Boolean) : []
    try {
      coverage = auditCoverage({
        slug,
        postPath,
        contextPath,
        strict: false,
        skip,
        write: false,
        quiet: true
      })
    } catch (error) {
      errors.push(`Coverage audit failed: ${error.message}`)
    }
    if (coverage?.gaps?.length) {
      const names = coverage.gaps.slice(0, 8).map(unit => `${unit.short} ${unit.subject}`).join('; ')
      const more = coverage.gaps.length > 8 ? ` (+${coverage.gaps.length - 8} more)` : ''
      failOrWarn(`${coverage.gaps.length} user-visible change${coverage.gaps.length === 1 ? '' : 's'} not covered: ${names}${more}. Add them to a section or Also shipped, or record a skip reason in ${WORK_DIR}/${slug}/coverage-skip.json.`)
    }
  }

  const repeatFindings = findRepeats({ slug, text, context })
  for (const finding of repeatFindings) failOrWarn(finding.message)
  const published = readPublishedPosts().find(post => post.slug === slug) || null

  const report = {
    file: postPath,
    slug,
    type,
    recorded: Boolean(published),
    publishedAt: published?.publishedAt || '',
    url: published?.url || '',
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
    coverage: coverage ? { total: coverage.total, covered: coverage.covered, gaps: coverage.gaps.length } : null,
    repeats: repeatFindings.length,
    errors,
    warnings,
    ok: errors.length === 0
  }

  console.log('')
  console.log(`Devlog check: ${postPath} (${type}${strict ? ', strict' : ''})`)
  console.log(`  body      ${bytes.toLocaleString()} / ${maxBytes.toLocaleString()} bytes (${formatBytes(maxBytes - bytes)} headroom)`)
  console.log(`  length    ${words} words (budget ${editorial.minWords}–${editorial.maxWords})`)
  console.log(`  images    ${images.length} (${formatBytes(imageBytes)})`)
  console.log(`  history   ${published ? `recorded ${published.url}` : 'not in docs/devlog-posts.json (unpublished local draft)'}`)
  console.log(`  hero video ${report.heroVideo || '(none)'}`)
  console.log(`  headings  ${h1.length} H1, ${h2Count} H2 (budget ${editorial.maxH2})`)
  if (description) console.log(`  preview   ${description.length}/${DESCRIPTION_MAX} chars`)
  if (report.coverage) console.log(`  coverage  ${report.coverage.covered}/${report.coverage.total} user-visible changes; ${report.coverage.gaps} gaps`)
  console.log(`  repeats   ${repeatFindings.length} possible dup${repeatFindings.length === 1 ? '' : 's'}`)
  console.log('')
  for (const warning of warnings) console.log(`  ⚠ ${warning}`)
  for (const error of errors) console.log(`  ✗ ${error}`)
  if (!warnings.length && !errors.length) console.log('  ✓ clean')
  return report
}
