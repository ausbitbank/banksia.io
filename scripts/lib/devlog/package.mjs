import { statSync } from 'node:fs'
import { IMAGE_BASE, SHOT_ROOT, WORK_DIR } from './config.mjs'
import { imageUrl } from './assets.mjs'
import { exists, formatBytes, gitMaybe, listFiles, readJson, rootPath, run } from './util.mjs'

export function packageShots (args) {
  const slug = args.slug
  if (!slug) throw new Error('Pass --slug <slug>')
  const dir = args.dir || `${SHOT_ROOT}/${slug}`
  if (!exists(dir)) throw new Error(`No screenshot directory: ${dir}`)
  const files = listFiles(dir, path => /\/\d{2,3}-[^/]+\.(png|jpe?g|webp)$/i.test(path))
  if (!files.length) throw new Error(`No images in ${dir}`)
  const total = files.reduce((sum, file) => sum + (exists(file) ? statSync(rootPath(file)).size : 0), 0)
  const isTour = args.type === 'tour' || (args.type !== 'devlog' && Boolean(readJson(`${WORK_DIR}/${slug}/tour.json`, null)))

  console.log(`Packaging ${files.length} images from ${dir} (${formatBytes(total)})`)
  if (args['dry-run']) {
    for (const file of files) console.log(`  ${file}`)
    return { dir, files }
  }

  run('git', ['add', '--', dir])
  const staged = gitMaybe(['diff', '--cached', '--name-only'])
  if (!staged) {
    console.log('  no staged changes')
  } else {
    const message = args.message || `docs: add ${slug} ${isTour ? 'feature-tour' : 'devlog'} screenshots`
    const commitArgs = args.amend ? ['commit', '--amend', '--no-edit'] : ['commit', '-m', message]
    run('git', commitArgs, { stdio: 'inherit' })
  }

  if (args.tag) {
    // Only range devlogs get a devlog-* tag: `collect` uses the newest one as
    // the start of the next range. A feature tour must never move that range.
    const prefix = isTour ? 'tour' : 'devlog'
    const tag = args.tag === true ? `${prefix}-${slug}` : String(args.tag)
    // Tag the range head, not the screenshot commit. If the post was published
    // before the screenshots were committed, tagging HEAD would skip every code
    // commit made in between on the next collect.
    const rangeHead = isTour ? '' : readJson(`${WORK_DIR}/${slug}/context.json`, null)?.range?.head
    const target = args['tag-target'] || rangeHead || ''
    run('git', ['tag', '-f', tag, ...(target ? [target] : [])], { stdio: 'inherit' })
    console.log(`  tag ${tag}${target ? ` at ${String(target).slice(0, 8)}` : ''}`)
  }

  if (args.push) {
    run('git', ['push'], { stdio: 'inherit' })
    if (args.tag) run('git', ['push', '--tags'], { stdio: 'inherit' })
  }

  const head = gitMaybe(['rev-parse', '--short', 'HEAD'])
  console.log(`  commit ${head || '(none)'}`)
  console.log(`  image base ${imageUrl(dir)}/`)
  console.log(`  sync first: node scripts/devlog.mjs sync --slug ${slug}`)
  console.log(`  assets host ${IMAGE_BASE}`)
  console.log('  draft was not committed')
  return { dir, files, commit: head }
}
