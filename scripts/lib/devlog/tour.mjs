import {
  AI_USAGE_LINE,
  BLOB_BASE,
  BLOG_DIR,
  DEFAULTS,
  DESCRIPTION_MAX,
  EDITORIAL,
  HIVE_MAX_BODY_BYTES,
  SHOT_RECIPES,
  SURFACES,
  WORK_DIR
} from './config.mjs'
import { SURFACE_TAGS, parseWorkstreams } from './collect.mjs'
import { latestPublishedPost } from './history.mjs'
import { imageUrl } from './assets.mjs'
import {
  ensureDir,
  exists,
  readJson,
  slugify,
  truncate,
  unique,
  writeJson,
  writeText
} from './util.mjs'

function surfaceFor (args) {
  const key = String(args.surface || args._[1] || '').trim()
  if (!key) {
    throw new Error(`Pass --surface <key>. Available surfaces: ${SURFACES.map(surface => surface.key).join(', ')}`)
  }
  const surface = SURFACES.find(item => item.key === key)
  if (!surface) {
    throw new Error(`Unknown surface "${key}". Available surfaces: ${SURFACES.map(item => item.key).join(', ')}`)
  }
  return surface
}

function tourDescription (surface) {
  const base = `A guided tour of ${surface.label} on banksia.io: how to get there and what it does.`
  if (base.length <= DESCRIPTION_MAX) return base
  const short = `A guided tour of ${surface.label} on banksia.io.`
  return short.length <= DESCRIPTION_MAX ? short : truncate(short, DESCRIPTION_MAX)
}

function tourTags (surface) {
  const tags = ['banksia', 'hive', 'feature-tour']
  const surfaceTag = SURFACE_TAGS[surface.key]
  if (surfaceTag) tags.push(surfaceTag)
  tags.push('open-source')
  return unique(tags).slice(0, 5)
}

function workstreamsFor (surface) {
  const all = parseWorkstreams()
  return (surface.docs || [])
    .map(id => all.find(doc => doc.id === id))
    .filter(Boolean)
    .map(doc => ({
      id: doc.id,
      path: doc.path,
      title: doc.title,
      status: doc.status,
      scope: doc.scope,
      tests: doc.tests
    }))
}

function planShots (surface) {
  return (surface.shots || [])
    .filter(recipe => SHOT_RECIPES[recipe])
    .map(recipe => ({
      recipe,
      surface: surface.key,
      enabled: true,
      alt: SHOT_RECIPES[recipe].alt,
      caption: SHOT_RECIPES[recipe].caption
    }))
}

function renderRoute (route) {
  const value = String(route || '').replace(/\{\{(\w+)\}\}/g, (_, key) => {
    const raw = DEFAULTS[key] ?? ''
    return key === 'search' ? encodeURIComponent(raw) : raw
  })
  if (!value) return ''
  return value.startsWith('http') ? value : `https://banksia.io${value.startsWith('/') ? '' : '/'}${value}`
}

function docLink (doc) {
  return `[${doc.id}](${BLOB_BASE}/${doc.path})`
}

function writeTourBrief ({ slug, surface, docs, meta, plan }) {
  const lines = []
  lines.push(`# Feature tour brief — ${slug}`)
  lines.push('')
  lines.push(`Surface: **${surface.label}** (\`${surface.key}\`)`)
  lines.push('')
  lines.push(`Title: **${meta.title}**`)
  lines.push(`Description: ${meta.description} (${meta.description.length}/${DESCRIPTION_MAX})`)
  lines.push(`Tags: ${meta.tags.join(', ')}`)
  lines.push('')
  lines.push('## Routes')
  lines.push('')
  if (surface.routes?.length) {
    for (const route of surface.routes) lines.push(`- \`${route}\` — ${renderRoute(route)}`)
  } else {
    lines.push('_No routes declared for this surface._')
  }
  lines.push('')
  lines.push('## Workstreams')
  lines.push('')
  if (docs.length) {
    for (const doc of docs) {
      lines.push(`- ${docLink(doc)} — ${doc.title}${doc.status ? ` (${doc.status})` : ''}`)
      if (doc.scope) lines.push(`  ${truncate(doc.scope, 280)}`)
    }
  } else {
    lines.push('_No workstream documents declared for this surface._')
  }
  lines.push('')
  lines.push('## Screenshot plan')
  lines.push('')
  lines.push('| Recipe | Route | Crop |')
  lines.push('| --- | --- | --- |')
  for (const shot of plan.shots) {
    const recipe = SHOT_RECIPES[shot.recipe]
    lines.push(`| ${shot.recipe} | \`${recipe.route}\` | ${recipe.crop || recipe.element || 'viewport'} |`)
  }
  lines.push('')
  lines.push('## Writing rules')
  lines.push('')
  lines.push('- This is a feature tour, not a range update. Cover one feature or one page.')
  lines.push('- Say who it is for, how to reach it and what the first five minutes look like.')
  lines.push('- One screenshot per step. Captions add context; they do not repeat the alt text.')
  lines.push('- Explain the safety, privacy or money model before the technical detail.')
  lines.push('- State the limits and the deployment status plainly. Do not imply a feature is live if it is only in the build.')
  lines.push(`- Target ${EDITORIAL.tour.targetWords} words and 5–8 screenshots. The chain limit is a rail, not a target.`)
  lines.push('- Link the workstream document at the end. Link the latest range devlog so readers can find the rest of the update.')
  lines.push('')
  lines.push('## Next commands')
  lines.push('')
  lines.push('```sh')
  lines.push(`node scripts/devlog.mjs shots --slug ${slug}`)
  lines.push(`node scripts/devlog.mjs sync --slug ${slug}`)
  lines.push(`node scripts/devlog.mjs draft --slug ${slug} --type tour`)
  lines.push(`node scripts/devlog.mjs check ${BLOG_DIR}/${slug}.md --type tour --strict`)
  lines.push('```')
  lines.push('')
  writeText(`${WORK_DIR}/${slug}/brief.md`, lines.join('\n'))
}

export function planTour (args) {
  const surface = surfaceFor(args)
  const slug = slugify(args.slug || `tour-${surface.key}`)
  ensureDir(`${WORK_DIR}/${slug}`)
  const docs = workstreamsFor(surface)
  const shots = planShots(surface)
  if (!shots.length) {
    throw new Error(`Surface "${surface.key}" has no screenshot recipes. Add one to SHOT_RECIPES first.`)
  }

  const meta = {
    type: 'tour',
    slug,
    title: args.title || `Feature tour: ${surface.label}`,
    description: args.description || tourDescription(surface),
    tags: args.tags
      ? String(args.tags).split(',').map(tag => tag.trim()).filter(Boolean).slice(0, 5)
      : tourTags(surface),
    surface: surface.key,
    routes: surface.routes || [],
    docs: surface.docs || [],
    previousPost: latestPublishedPost('devlog'),
    generatedAt: new Date().toISOString()
  }
  const plan = {
    slug,
    baseUrl: DEFAULTS.baseUrl,
    output: `docs/screenshots/devlog/${slug}`,
    vars: {
      account: DEFAULTS.account,
      post: DEFAULTS.post,
      block: DEFAULTS.block,
      search: DEFAULTS.search
    },
    shots
  }
  const tour = {
    slug,
    type: 'tour',
    generatedAt: meta.generatedAt,
    surface: {
      key: surface.key,
      label: surface.label,
      routes: surface.routes || [],
      docs: surface.docs || [],
      shots: surface.shots || []
    },
    workstreams: docs,
    meta,
    plan
  }

  writeJson(`${WORK_DIR}/${slug}/tour.json`, tour)
  writeJson(`${WORK_DIR}/${slug}/meta.json`, meta)
  writeJson(`${WORK_DIR}/${slug}/shots.json`, plan)
  writeTourBrief({ slug, surface, docs, meta, plan })

  console.log(`Feature tour planned: ${meta.title}`)
  console.log(`  surface   ${surface.label} (${surface.key})`)
  console.log(`  docs      ${docs.length ? docs.map(doc => doc.id).join(', ') : '(none)'}`)
  console.log(`  shots     ${shots.map(shot => shot.recipe).join(', ')}`)
  console.log(`  ${WORK_DIR}/${slug}/brief.md`)
  console.log(`  ${WORK_DIR}/${slug}/shots.json`)
  return tour
}

function tourImages (tour, results) {
  const enabled = (tour.plan?.shots || []).filter(shot => shot.enabled !== false)
  const captured = new Map((results?.shots || []).map(shot => [shot.recipe, shot]))
  return enabled.map((shot, index) => {
    if (captured.has(shot.recipe)) return captured.get(shot.recipe)
    const file = `${tour.plan.output}/${String(index + 1).padStart(2, '0')}-${shot.recipe}.png`
    return {
      recipe: shot.recipe,
      file,
      url: imageUrl(file),
      alt: shot.alt || shot.recipe,
      caption: shot.caption
    }
  })
}

export function draftTour (args) {
  const slug = slugify(args.slug || args._[0] || '')
  if (!slug) throw new Error('Pass --slug <slug> (from `devlog tour`)')
  let tour = readJson(`${WORK_DIR}/${slug}/tour.json`, null)
  if (!tour && args.surface) {
    planTour({ ...args, slug })
    tour = readJson(`${WORK_DIR}/${slug}/tour.json`, null)
  }
  if (!tour) throw new Error(`No tour at ${WORK_DIR}/${slug}/tour.json. Run \`node scripts/devlog.mjs tour --surface <key>\` first.`)

  const meta = readJson(`${WORK_DIR}/${slug}/meta.json`, tour.meta)
  if (args.title) meta.title = args.title
  if (args.description) meta.description = args.description
  if (args.tags) meta.tags = String(args.tags).split(',').map(tag => tag.trim()).filter(Boolean).slice(0, 5)

  const out = args.out || `${BLOG_DIR}/${slug}.md`
  if (exists(out) && !args.force) throw new Error(`${out} already exists. Pass --force to overwrite.`)

  const results = readJson(`${WORK_DIR}/${slug}/shots-results.json`, null)
  const images = tourImages(tour, results)
  const docs = (tour.workstreams || []).slice(0, EDITORIAL.tour.maxUnderTheHoodLinks)
  const routes = (tour.surface?.routes || []).slice(0, 4)

  const lines = []
  lines.push(`# ${meta.title}`)
  lines.push('')
  lines.push(`*Feature tour · ${tour.surface?.label || meta.surface}*`)
  lines.push('')
  lines.push('<!-- DEVLOG: Add a hero image if one captures the feature better than the walkthrough steps. Otherwise delete this block. -->')
  lines.push('')
  lines.push('<!-- DEVLOG: Write two short paragraphs. Say who this tour is for and what problem the feature solves. Do not recap the changelog. -->')
  lines.push('')
  lines.push('**The short version:** <!-- DEVLOG: One or two sentences a reader can repeat to someone else. -->')
  lines.push('')
  lines.push('**Who it is for:** <!-- DEVLOG: Name the reader and the task, for example "a blog owner who wants a custom domain". -->')
  lines.push('')
  lines.push('**How to get there:**')
  lines.push('')
  if (routes.length) {
    routes.forEach((route, index) => {
      lines.push(`${index + 1}. Open [${route}](${renderRoute(route)}).`)
    })
  } else {
    lines.push('1. <!-- DEVLOG: Write the first click or URL. -->')
  }
  lines.push('')
  lines.push('## What it does')
  lines.push('')
  lines.push('<!-- DEVLOG: Explain the feature in plain English. Two or three short paragraphs. Say what is new, what it replaces and what it does not do. -->')
  lines.push('')
  lines.push('## Walkthrough')
  lines.push('')
  if (images.length) {
    images.forEach((image, index) => {
      lines.push(`### Step ${index + 1} — <!-- DEVLOG: Name the step. -->`)
      lines.push('')
      lines.push(`![${image.alt || image.recipe}](${image.url || image.file})`)
      if (image.caption) lines.push(`*${image.caption}*`)
      lines.push('')
      lines.push('<!-- DEVLOG: One short paragraph: what the reader should notice in this screenshot and what to do next. -->')
      lines.push('')
    })
  } else {
    lines.push('<!-- DEVLOG: Add at least one screenshot. Run `devlog shots --slug ' + slug + '` first. -->')
    lines.push('')
  }
  lines.push('## Why it works this way')
  lines.push('')
  lines.push('<!-- DEVLOG: Explain the safety, privacy, money or moderation model. This is the part that makes the feature trustworthy. -->')
  lines.push('')
  lines.push('## Limits and status')
  lines.push('')
  lines.push('<!-- DEVLOG: State what is live, what is preview and what is deliberately deferred. No dates. -->')
  lines.push('')
  if (docs.length) {
    lines.push('## Under the hood')
    lines.push('')
    lines.push(docs.map(docLink).join(', '))
    lines.push('')
  }
  lines.push('## Try it and tell us')
  lines.push('')
  if (routes.length) {
    lines.push(`Start at ${routes.map(route => `[${route}](${renderRoute(route)})`).join(' or ')}.`)
    lines.push('')
  }
  if (meta.previousPost?.url) {
    lines.push(`The latest build update is [${meta.previousPost.title || meta.previousPost.slug}](${meta.previousPost.url}).`)
    lines.push('')
  }
  lines.push('If something is confusing or a step is missing, [open an issue](https://github.com/ausbitbank/banksia.io/issues) or reply to the post.')
  lines.push('')
  lines.push(AI_USAGE_LINE)
  lines.push('')
  writeText(out, lines.join('\n'))

  const description = String(meta.description || '')
  const body = lines.join('\n')
  const words = body.split(/\s+/).filter(Boolean).length
  const bytes = Buffer.byteLength(body)
  const report = {
    out,
    type: 'tour',
    bytes,
    words,
    maxBytes: HIVE_MAX_BODY_BYTES,
    description,
    descriptionLength: description.length,
    descriptionMax: DESCRIPTION_MAX,
    steps: images.length,
    placeholders: (body.match(/DEVLOG:/g) || []).length
  }
  writeJson(`${WORK_DIR}/${slug}/draft-report.json`, report)
  console.log(`Draft: ${out}`)
  console.log(`  ${bytes} bytes (limit ${HIVE_MAX_BODY_BYTES}), ${words} words, ${description.length}/${DESCRIPTION_MAX} description chars`)
  console.log(`  ${images.length} walkthrough steps, ${report.placeholders} editor placeholders`)
  if (description.length > DESCRIPTION_MAX) console.warn(`  ⚠ description is ${description.length - DESCRIPTION_MAX} chars over the preview limit`)
  if (bytes > HIVE_MAX_BODY_BYTES) console.warn('  ⚠ body exceeds the Hive limit')
  if (words > EDITORIAL.tour.maxWords) console.warn(`  ⚠ ${words} words is over the ${EDITORIAL.tour.maxWords}-word tour budget`)
  return report
}
