import {
  AI_USAGE_LINE,
  BLOB_BASE,
  DEFAULTS,
  DESCRIPTION_MAX,
  EDITORIAL,
  WORK_DIR,
  BLOG_DIR,
  HIVE_MAX_BODY_BYTES,
  POLL_SECTION_HINT,
  DISCORD_LINE,
  POLL_SECTION_TITLE
} from './config.mjs'
import { makePoll } from './poll.mjs'
import { imageUrl } from './assets.mjs'
import { draftTour } from './tour.mjs'
import {
  exists,
  readJson,
  readText,
  slugify,
  unique,
  writeJson,
  writeText
} from './util.mjs'

function numbersText (values) {
  const numbers = unique(values).sort((a, b) => a - b)
  const groups = []
  for (const number of numbers) {
    const last = groups[groups.length - 1]
    if (last && number === last[last.length - 1] + 1) last.push(number)
    else groups.push([number])
  }
  return groups.map(group => {
    if (group.length === 1) return `#${group[0]}`
    if (group.length === 2) return `#${group[0]}, #${group[1]}`
    return `#${group[0]}–#${group[group.length - 1]}`
  }).join(', ')
}

function praiseFromContext (context) {
  const people = (context.contributors || []).filter(item => item.issues?.length || item.prs?.length || item.comments?.length || item.reviews?.length)
  if (!people.length) return ''
  const parts = people.slice(0, 6).map(person => {
    const bits = []
    if (person.issues?.length) bits.push(`issues ${numbersText(person.issues)}`)
    if (person.prs?.length) bits.push(`PRs ${numbersText(person.prs)}`)
    if (person.comments?.length) bits.push(`comments on ${numbersText(person.comments)}`)
    if (person.reviews?.length) bits.push(`reviews on ${numbersText(person.reviews)}`)
    return `@${person.login || person.name} (${bits.join(', ')})`
  })
  return `Thank you to ${parts.join(', ')} — these reports and contributions directly shaped this update.`
}

function sectionImages (section, plan, results, limit = 2) {
  const enabled = (plan.shots || []).filter(shot => shot.enabled !== false)
  const indexes = new Map(enabled.map((shot, index) => [shot.recipe, index + 1]))
  const captured = new Map((results?.shots || []).map(shot => [shot.recipe, shot]))
  return enabled
    .filter(shot => section.surfaces.includes(shot.surface))
    .slice(0, limit)
    .map(shot => {
      if (captured.has(shot.recipe)) {
        const result = captured.get(shot.recipe)
        // Rebuild from the current asset origin so re-drafting an older slug
        // picks up the move off GitHub raw.
        return { ...result, url: imageUrl(result.file) }
      }
      const index = String(indexes.get(shot.recipe) || 0).padStart(2, '0')
      const file = `${plan.output}/${index}-${shot.recipe}.png`
      return {
        name: shot.recipe,
        surface: shot.surface,
        file,
        url: imageUrl(file),
        alt: shot.alt,
        caption: shot.caption
      }
    })
}

function docForSurface (id, surfaceKey, context) {
  const candidates = (context.workstreams || []).filter(doc => doc.id === id)
  if (!candidates.length) return null
  const key = String(surfaceKey || '').toLowerCase()
  return candidates.find(doc => key && doc.path.toLowerCase().includes(key)) || candidates[0]
}

function sectionDocs (section, context, limit = 2) {
  const links = section.surfaces.flatMap(key => {
    const surface = context.surfaces.find(item => item.key === key)
    if (!surface) return []
    return (surface.docs || [])
      .map(id => docForSurface(id, key, context))
      .filter(Boolean)
      .map(doc => `[${doc.id}](${BLOB_BASE}/${doc.path})`)
  })
  return unique(links).slice(0, limit).join(', ')
}

function renderRoute (route) {
  const vars = { ...DEFAULTS }
  const value = String(route || '').replace(/\{\{(\w+)\}\}/g, (_, key) => {
    const raw = vars[key] ?? ''
    return key === 'search' ? encodeURIComponent(raw) : raw
  })
  if (!value) return ''
  return value.startsWith('http') ? value : `https://banksia.io${value.startsWith('/') ? '' : '/'}${value}`
}

function heroVideoBlock (args, slug, meta) {
  const fromArgs = args.video
    ? { src: args.video, poster: args.poster, alt: args['video-alt'] }
    : null
  const fromFile = readJson(`${WORK_DIR}/${slug}/video.json`, null)
  const video = fromArgs?.src ? fromArgs : fromFile || meta.heroVideo || null
  if (!video?.src) {
    return '<!-- DEVLOG: Add the 30-second recap video above the short version: [![specific alt text](poster)](video). Render it with HyperFrames from real app captures, upload the MP4 and poster to files.banksia.io/docs/screenshots/devlog/promo/, then save their URLs in .devlog/' + slug + '/video.json or pass --video and --poster. -->'
  }
  if (!video.poster || !video.alt) {
    throw new Error('Hero video needs src, poster and alt (use video.json or --video/--poster/--video-alt).')
  }
  return `[![${video.alt}](${video.poster})](${video.src})`
}

function tryItForSection (section, context) {
  const routes = unique(section.surfaces.flatMap(key => {
    const surface = context.surfaces.find(item => item.key === key)
    return surface?.routes || []
  })).filter(Boolean).slice(0, 2)
  if (!routes.length) return '**Try it:** [banksia.io](https://banksia.io).'
  return `**Try it:** ${routes.map(route => {
    const url = renderRoute(route)
    const label = route.replace(/\{\{(\w+)\}\}/g, (_, key) => DEFAULTS[key] ?? '')
    return `[${label}](${url})`
  }).join(' · ')}.`
}

function shortVersion (sections, context) {
  return sections.map(section => {
    const surfaces = section.surfaces
      .map(key => context.surfaces.find(item => item.key === key))
      .filter(Boolean)
    const labels = surfaces
      .map(item => item.label.toLowerCase())
      .filter(label => !section.title.toLowerCase().includes(label.split(' ')[0]))
      .slice(0, 3)
      .join(', ')
    return `- **${section.title}.**${labels ? ` ${labels}.` : ''}`
  }).join('\n')
}

export function selectSections (context, args = {}) {
  const sections = context.suggested?.sections || []
  if (!sections.length) return { primary: [], secondary: [] }
  const limit = args['all-sections']
    ? sections.length
    : Number(args['max-sections'] || EDITORIAL.devlog.maxSections)
  // Older contexts did not store a section score. Derive one from the surface
  // activity so re-drafting an old range still selects the busiest sections.
  const scored = sections.map(section => ({
    ...section,
    score: section.score ?? section.surfaces.reduce((total, key) => {
      const surface = context.surfaces.find(item => item.key === key)
      return total + (surface?.score || 0)
    }, 0)
  }))
  const explicit = args.sections
    ? String(args.sections).split(',').map(value => value.trim()).filter(Boolean)
    : null
  const ranked = [...scored].sort((a, b) => (b.score || 0) - (a.score || 0))
  const chosen = explicit
    ? new Set(explicit)
    : new Set(ranked.slice(0, Math.max(1, limit)).map(section => section.key))
  const primary = explicit
    ? explicit.map(key => scored.find(section => section.key === key)).filter(Boolean)
    : scored.filter(section => chosen.has(section.key))
  return {
    primary,
    secondary: scored.filter(section => !chosen.has(section.key))
  }
}

function secondaryLine (section, context) {
  const labels = section.surfaces
    .map(key => context.surfaces.find(item => item.key === key))
    .filter(Boolean)
    .map(surface => surface.label)
    .slice(0, 2)
    .join(', ')
  return `- **${section.title}.**${labels ? ` ${labels}.` : ''}`
}

export function draft (args) {
  if (args.type === 'tour' || args.tour) return draftTour(args)

  const slug = slugify(args.slug || args._[0] || '')
  if (!slug) throw new Error('Pass --slug <slug> (from collect)')
  const context = readJson(`${WORK_DIR}/${slug}/context.json`)
  if (!context) throw new Error(`No context at ${WORK_DIR}/${slug}/context.json. Run collect first.`)
  const metaPath = `${WORK_DIR}/${slug}/meta.json`
  const plan = readJson(`${WORK_DIR}/${slug}/shots.json`, { shots: [] })
  const results = readJson(`${WORK_DIR}/${slug}/shots-results.json`, null)
  const meta = readJson(metaPath, context.meta)
  if (args.title) meta.title = args.title
  if (args.description) meta.description = args.description
  if (args.tags) meta.tags = String(args.tags).split(',').map(tag => tag.trim()).filter(Boolean).slice(0, 5)
  // Overrides passed to draft must survive into check/publish; meta.json is
  // the single source the later gates read.
  writeJson(metaPath, meta)

  const out = args.out || `${BLOG_DIR}/${slug}.md`
  if (exists(out) && !args.force) throw new Error(`${out} already exists. Pass --force to overwrite.`)

  const range = context.range
  const stats = context.stats
  const { primary, secondary } = selectSections(context, args)
  const pollSections = primary.length >= 2 ? primary : [...primary, ...secondary]
  const poll = makePoll(pollSections, meta.poll || meta.pollSuggestion || {})
  const lines = []
  lines.push(`# ${meta.title}`)
  lines.push('')
  lines.push(`*Build update for ${range.sinceDate} to ${range.untilDate}.*`)
  lines.push('')
  if (meta.previousPost?.url) {
    lines.push(`Last time: [${meta.previousPost.title || meta.previousPost.slug}](${meta.previousPost.url}).`)
    lines.push('')
  }
  lines.push(`<!-- DEVLOG: Write two short paragraphs. The first says what a reader can do now; the second says why it matters or gives one concrete number. Keep each under 80 words. Do not start with the commit count. Suggested facts: ${stats.commits} commits, ${stats.filesChanged} files, +${stats.insertions.toLocaleString()} / −${stats.deletions.toLocaleString()}. -->`)
  lines.push('')
  lines.push('**Status:** <!-- DEVLOG: Live / Preview / Not yet deployed. Be exact and do not claim a deploy that was not smoke-tested. -->')
  lines.push('')
  lines.push(`**Try it:** [banksia.io](https://banksia.io). **Feedback:** [open an issue](https://github.com/ausbitbank/banksia.io/issues).`)
  lines.push('')
  lines.push(heroVideoBlock(args, slug, meta))
  lines.push('')
  lines.push('The short version:')
  lines.push('')
  lines.push(shortVersion(primary, context))
  lines.push('')
  if (secondary.length) {
    lines.push('The rest of the range is in **Also shipped** at the end. Technical readers can follow the workstream links in each section.')
  } else {
    lines.push('Technical readers can follow the workstream links at the end of each section.')
  }
  lines.push('')
  lines.push('---')
  lines.push('')

  for (const section of primary) {
    lines.push(`## ${section.title}`)
    lines.push('')
    const images = sectionImages(section, plan, results, EDITORIAL.devlog.maxSectionImages)
    for (const image of images) {
      const url = image.url || image.file
      lines.push(`![${image.alt || image.name}](${url})`)
      if (image.caption) lines.push(`*${image.caption}*`)
      lines.push('')
    }
    lines.push(`<!-- DEVLOG: Write 2–3 short paragraphs (about ${EDITORIAL.devlog.targetWords / EDITORIAL.devlog.maxSections} words total). ${section.promise} -->`)
    lines.push('')
    lines.push('_Write the user-visible change first, then the one detail or number that proves it._')
    lines.push('')
    lines.push(tryItForSection(section, context))
    lines.push('')
    const links = sectionDocs(section, context, EDITORIAL.devlog.maxUnderTheHoodLinks)
    if (links) {
      lines.push(`**Under the hood:** ${links}`)
      lines.push('')
    }
    lines.push('---')
    lines.push('')
  }

  if (secondary.length) {
    lines.push('## Also shipped')
    lines.push('')
    lines.push('<!-- DEVLOG: Keep each item to one line. Link the issue, PR or workstream when one exists. Drop anything that is not user-visible. -->')
    lines.push('')
    for (const section of secondary) lines.push(secondaryLine(section, context))
    lines.push('')
    lines.push('---')
    lines.push('')
  }

  lines.push('## Thanks')
  lines.push('')
  lines.push('<!-- DEVLOG: Thank external reporters, reviewers and commenters by handle. Say what their feedback changed. Keep it to 2–4 sentences. -->')
  const praise = praiseFromContext(context) || readTextSafe(`${WORK_DIR}/${slug}/praise.md`).trim()
  if (praise) {
    lines.push('')
    lines.push(praise)
  }
  if (context.issues?.length) {
    lines.push('')
    lines.push('Issues touched in this range:')
    for (const issue of context.issues.slice(0, 8)) {
      lines.push(`- #${issue.number} ${issue.title} — @${issue.author || 'unknown'}`)
    }
  }
  lines.push('')
  lines.push('---')
  lines.push('')
  lines.push('## What\'s next')
  lines.push('')
  lines.push('<!-- DEVLOG: List 3–4 concrete next steps. Do not promise dates. -->')
  lines.push('')
  lines.push(AI_USAGE_LINE)
  lines.push('')
  lines.push('The code is open source at [github.com/ausbitbank/banksia.io](https://github.com/ausbitbank/banksia.io). If something looks wrong or a feature would make the site more useful, open an issue or reply here.')
  lines.push('')
  lines.push('---')
  lines.push('')
  lines.push(`## ${POLL_SECTION_TITLE}`)
  lines.push('')
  lines.push(`**${poll.question}** ${POLL_SECTION_HINT}`)
  lines.push('')
  lines.push(DISCORD_LINE)
  lines.push('')
  writeText(out, lines.join('\n'))

  const description = String(meta.description || '')
  const body = lines.join('\n')
  const words = body.split(/\s+/).filter(Boolean).length
  const bytes = Buffer.byteLength(body)
  const report = {
    out,
    type: 'devlog',
    bytes,
    words,
    maxBytes: HIVE_MAX_BODY_BYTES,
    description,
    descriptionLength: description.length,
    descriptionMax: DESCRIPTION_MAX,
    sections: primary.length,
    alsoShipped: secondary.length,
    images: (results?.shots || []).length,
    placeholders: (body.match(/DEVLOG:/g) || []).length,
    poll: { question: poll.question, choices: poll.choices }
  }
  writeJson(`${WORK_DIR}/${slug}/poll.json`, poll)
  writeJson(`${WORK_DIR}/${slug}/draft-report.json`, report)
  console.log(`Draft: ${out}`)
  console.log(`  ${bytes} bytes (limit ${HIVE_MAX_BODY_BYTES}), ${words} words, ${description.length}/${DESCRIPTION_MAX} description chars`)
  console.log(`  ${primary.length} main sections, ${secondary.length} also-shipped items, ${report.images} captured images`)
  console.log(`  ${report.placeholders} editor placeholders, poll "${poll.question}" (${poll.choices.length} choices)`)
  if (description.length > DESCRIPTION_MAX) console.warn(`  ⚠ description is ${description.length - DESCRIPTION_MAX} chars over the preview limit`)
  if (bytes > HIVE_MAX_BODY_BYTES) console.warn('  ⚠ body exceeds the Hive limit')
  if (words > EDITORIAL.devlog.maxWords) console.warn(`  ⚠ ${words} words is over the ${EDITORIAL.devlog.maxWords}-word devlog budget; move detail to a feature tour`)
  return report
}

function readTextSafe (path) {
  try {
    return readText(path)
  } catch {
    return ''
  }
}
