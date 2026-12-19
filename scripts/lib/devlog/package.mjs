import { statSync } from 'node:fs'
import { IMAGE_BASE, SHOT_ROOT, WORK_DIR } from './config.mjs'
import { imageUrl } from './assets.mjs'
import { exists, formatBytes, gitMaybe, listFiles, readJson, rootPath, run } from './util.mjs'

export function packageShots (args) {
  const slug = args.slug
  if (!slug) throw new Error('Pass --slug <slug>')
  const dir = args.dir || `${SHOT_ROOT}/${slug}`
  if (!exists(dir)) throw new Error(`No screenshot directory: ${dir}`)
  const files = listFiles(dir, path => /\.(png|jpe?g|webp|mp4|webm)$/i.test(path))
  if (!files.length) throw new Error(`No images or videos in ${dir}`)
  const total = files.reduce((sum, file) => sum + (exists(file) ? statSync(rootPath(file)).size : 0), 0)
  const isTour = args.type === 'tour' || (args.type !== 'devlog' && Boolean(readJson(`${WORK_DIR}/${slug}/tour.json`, null)))

  console.log(`Packaging ${files.length} media files from ${dir} (${formatBytes(total)})`)
  if (args['dry-run']) {
    for (const file of files) console.log(`  ${file}`)
    return { dir, files }
  }

  run('git', ['add', '--', dir])
  const staged = gitMaybe(['diff', '--cached', '--name-only', '--', dir])
  if (!staged) {
    console.log('  no staged changes in ' + dir)
  } else {
    const message = args.message || `docs: add ${slug} ${isTour ? 'feature-tour' : 'devlog'} screenshots`
    const commitArgs = args.amend ? ['commit', '--amend', '--no-edit'] : ['commit', '-m', message]
    // Limit the commit to this slug's directory so unrelated staged work is
    // never swept into a screenshot commit.
    run('git', [...commitArgs, '--', dir], { stdio: 'inherit' })
    const unrelated = gitMaybe(['diff', '--cached', '--name-only'])
      .split('\n').map(value => value.trim()).filter(Boolean)
    if (unrelated.length) console.log(`  left ${unrelated.length} unrelated staged path(s) untouched`)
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
    if (target) gitMaybe(['rev-parse', '--verify', `${target}^{commit}`])
    const targetCommit = target ? gitMaybe(['rev-parse', `${target}^{commit}`]) : gitMaybe(['rev-parse', 'HEAD'])
    const existingCommit = gitMaybe(['rev-parse', '-q', '--verify', `refs/tags/${tag}^{commit}`])
    if (existingCommit && existingCommit !== targetCommit && !args['force-tag']) {
      throw new Error(`Tag ${tag} already points at ${existingCommit.slice(0, 8)}, not ${targetCommit.slice(0, 8)}. Pass --force-tag to move it.`)
    }
    if (!existingCommit || existingCommit !== targetCommit) {
      run('git', ['tag', '-f', tag, targetCommit], { stdio: 'inherit' })
    }
    console.log(`  tag ${tag} at ${targetCommit.slice(0, 8)}`)
  }

  if (args.push) {
    run('git', ['push'], { stdio: 'inherit' })
    if (args.tag) {
      const prefix = isTour ? 'tour' : 'devlog'
      const tag = args.tag === true ? `${prefix}-${slug}` : String(args.tag)
      run('git', ['push', 'origin', `refs/tags/${tag}`], { stdio: 'inherit' })
    }
  }

  const head = gitMaybe(['rev-parse', '--short', 'HEAD'])
  console.log(`  commit ${head || '(none)'}`)
  console.log(`  image base ${imageUrl(dir)}/`)
  console.log(`  sync first: node scripts/devlog.mjs sync --slug ${slug}`)
  console.log(`  assets host ${IMAGE_BASE}`)
  console.log('  draft was not committed')
  return { dir, files, commit: head }
}
