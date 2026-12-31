#!/usr/bin/env node
import { collect } from './lib/devlog/collect.mjs'
import { planTour } from './lib/devlog/tour.mjs'
import { shots, listRecipes } from './lib/devlog/shots.mjs'
import { draft } from './lib/devlog/draft.mjs'
import { check } from './lib/devlog/check.mjs'
import { packageShots } from './lib/devlog/package.mjs'
import { syncAssets } from './lib/devlog/assets.mjs'
import { recordPublishedPost } from './lib/devlog/history.mjs'
import { auditCoverage } from './lib/devlog/coverage.mjs'
import { parseArgs, gitMaybe, formatBytes } from './lib/devlog/util.mjs'
import { HIVE_MAX_BODY_BYTES, DESCRIPTION_MAX, WORK_DIR, IMAGE_BASE } from './lib/devlog/config.mjs'

const HELP = `
devlog — build a Hive development blog post from git, GitHub and the live site

Usage:
  node scripts/devlog.mjs collect  [--slug <slug>] [--title "..."] [--description "..."] [--tags a,b,c] [--tests]
                                  [--no-github] [--no-comments] [--no-pr-comments] [--allow-overlap] [range flags]
  node scripts/devlog.mjs tour     --surface <key> [--slug <slug>] [--title "..."] [--description "..."] [--tags a,b,c]
  node scripts/devlog.mjs shots    (--slug <slug> | --plan <file>) [--only home,wallet] [--base-url <url>] [--build] [--list]
  node scripts/devlog.mjs sync     --slug <slug> [--dir <path>] [--dry-run] [--host <ssh-host>] [--no-verify]
  node scripts/devlog.mjs draft    --slug <slug> [--type devlog|tour] [--tour] [--surface <key>] [--sections blog,vault]
                                  [--max-sections 5] [--all-sections] [--title "..."] [--description "..."] [--tags a,b,c]
                                  [--video <url>] [--poster <url>] [--video-alt "..."] [--force] [--out <file>]
  node scripts/devlog.mjs check    <post.md> [--slug <slug>] [--type devlog|tour] [--description "..."] [--meta <file>]
                                  [--tags a,b,c] [--max-bytes N] [--warn-bytes N] [--skip <key=why>] [--strict]
  node scripts/devlog.mjs coverage --slug <slug> [--post <post.md>] [--context <context.json>]
                                  [--skip <scope|hash|#pr>=<why>] [--strict]
  node scripts/devlog.mjs package  --slug <slug> [--type devlog|tour] [--dir <path>] [--dry-run] [--message "..."]
                                  [--amend] [--tag [name]] [--tag-target <commit>] [--force-tag] [--push]
  node scripts/devlog.mjs record   --slug <slug> --url <hive-post-url> [--type devlog|tour] [--account banksia-io]
                                  [--date YYYY-MM-DD] [--title "..."] [--commit <rev>] [--recorded-at <iso>]
  node scripts/devlog.mjs status
  node scripts/devlog.mjs recipes

Range:
  --since 2026-11-18        start date (inclusive)
  --until 2026-11-21        end date (inclusive)
  --from <commit>           start commit (exclusive)
  --to <commit>             end commit (default HEAD)
  --last 3                  last N days when no --since/--from
  If none are given the last devlog-* tag is used; otherwise the last 3 days.

Outputs:
  ${WORK_DIR}/<slug>/brief.md          the evidence pack to read first
  ${WORK_DIR}/<slug>/context.json      machine-readable range collection
  ${WORK_DIR}/<slug>/tour.json         one-surface feature-tour context
  ${WORK_DIR}/<slug>/shots.json        editable screenshot plan
  ${WORK_DIR}/<slug>/shots-results.json
  ${WORK_DIR}/<slug>/pr-notes.md       PR descriptions and review comments
  ${WORK_DIR}/<slug>/meta.json         title, 120-char description, tags, poll
  ${WORK_DIR}/<slug>/poll.json         Hive Open Polls definition for publishing
  ${WORK_DIR}/<slug>/praise.md         ready-to-paste contributor thanks
  ${WORK_DIR}/<slug>/coverage.md       per-commit coverage checklist
  ${WORK_DIR}/<slug>/coverage.json
  docs/screenshots/devlog/<slug>/      cropped screenshots
  docs/blog/<slug>.md                  the draft
  docs/devlog-posts.json               published-post history and previous-post link

Rules:
  - Cadence follows shipped work, not a calendar. Publish a range devlog when
    there are 3–5 user-visible changes worth showing; split a larger batch or
    cover a single feature with a tour instead of padding a post.
  - One post, one job. A range devlog covers 3–5 user-visible changes; a
    feature tour covers one feature or page. Tell each story once: a feature
    already shown in a published post belongs in "Also shipped" or not at all,
    not in a new headline section. check --strict flags repeated titles,
    headings and near-identical sections.
  - Split a section into a feature tour when it needs more than ~350 words,
    more than two screenshots, or explains money, keys, identity or moderation.
  - Body limit ${HIVE_MAX_BODY_BYTES} bytes, but aim for 15–30 KB. The limit is
    a rail, not a target.
  - Preview description max ${DESCRIPTION_MAX} characters.
  - Open with the user-visible change, then a "Try it" route. Keep the
    "Under the hood" line to at most two links.
  - Thank external issue reporters, PR authors, reviewers and commenters.
  - Read pr-notes.md before coverage; a chore, refactor or fix PR can still ship
    a user-visible change that its commit subject hides.
  - check --strict audits every product commit in context.json: each one must be
    reflected in the post or given an explicit reason in
    ${WORK_DIR}/<slug>/coverage-skip.json ({"scope|hash|#issue": "why"}). check
    --strict is the publishing gate; collect also refuses a range whose head is
    already inside an earlier published post's range.
  - Finish every devlog with the poll section ("## What should we build next?"
    or the legacy "## This week's poll") and a question ending in "?".
    poll.json carries the choices for json_metadata at publish.
  - Close with the Banksia Discord invite after the poll. check --strict fails
    without it.
  - Thank people, never GitHub bots. check --strict rejects bot handles in the
    thanks section.
  - Declare AI usage in the body and in json_metadata.ai_tools; publishing
    refuses a post without both.
  - Crop screenshots to the feature; omit global chrome.
  - Commit screenshots only. Never commit the draft or .devlog working data.
  - Images are served from ${IMAGE_BASE}/; run sync after capture and before publishing.
  - Publish the series from @banksia-io. Record the account and type so the
    next post links the previous devlog, not an unrelated tour.
  - docs/blog/*.md and .devlog/ are local working data. Only entries in
    docs/devlog-posts.json are published history; check prints whether the
    slug is recorded. Do not hand-add an unrecorded draft to the history.

Examples:
  node scripts/devlog.mjs collect --since 2026-11-27 --until 2026-12-01 --slug 2026-12-01
  node scripts/devlog.mjs tour --surface blog --slug tour-blog
  node scripts/devlog.mjs shots --slug 2026-12-01 --only home,wallet,lightning
  node scripts/devlog.mjs shots --slug tour-blog
  node scripts/devlog.mjs sync --slug 2026-12-01
  node scripts/devlog.mjs draft --slug 2026-12-01
  node scripts/devlog.mjs draft --slug tour-blog --type tour
  node scripts/devlog.mjs check docs/blog/2026-12-01.md --strict
  node scripts/devlog.mjs check docs/blog/tour-blog.md --type tour --strict
  node scripts/devlog.mjs coverage --slug 2026-12-01 --strict
  node scripts/devlog.mjs package --slug 2026-12-01 --amend

Read docs/DEVLOG.md before writing. It contains the editorial checklist and the shot recipe schema.
`.trim()

function status () {
  const tag = gitMaybe(['tag', '--list', 'devlog-*', '--sort=-creatordate']).split('\n')[0] || ''
  const head = gitMaybe(['rev-parse', '--short', 'HEAD'])
  const count = tag ? gitMaybe(['rev-list', '--count', `${tag}..HEAD`]) : gitMaybe(['rev-list', '--count', '-n', '1', 'HEAD'])
  const last = gitMaybe(['log', '-1', '--format=%h %ad %s', '--date=short'])
  console.log(`HEAD        ${head}`)
  console.log(`last tag    ${tag || '(none)'}`)
  console.log(`since tag   ${count || 0} commits`)
  console.log(`last commit ${last}`)
  console.log(`work dir    ${WORK_DIR}`)
  console.log(`limits      body ${formatBytes(HIVE_MAX_BODY_BYTES)}, description ${DESCRIPTION_MAX} chars`)
}

async function main () {
  const args = parseArgs(process.argv.slice(2))
  const command = args._[0]
  if (!command || command === 'help' || args.help) {
    console.log(HELP)
    return
  }
  if (command === 'recipes') {
    console.log(listRecipes().join('\n'))
    return
  }
  if (command === 'status') {
    status()
    return
  }
  if (command === 'collect') {
    await collect(args)
    return
  }
  if (command === 'tour') {
    planTour(args)
    return
  }
  if (command === 'shots') {
    await shots(args)
    return
  }
  if (command === 'sync') {
    await syncAssets(args)
    return
  }
  if (command === 'draft') {
    draft(args)
    return
  }
  if (command === 'check') {
    const report = check({ ...args, file: args.file || args._[1] })
    if (!report.ok) process.exitCode = 1
    return
  }
  if (command === 'coverage') {
    auditCoverage({
      slug: args.slug || args._[1],
      postPath: args.post,
      contextPath: args.context,
      strict: Boolean(args.strict),
      skip: args.skip ? [String(args.skip)] : []
    })
    return
  }
  if (command === 'package') {
    packageShots({ ...args, slug: args.slug || args._[1] })
    return
  }
  if (command === 'record') {
    recordPublishedPost(args)
    return
  }
  throw new Error(`Unknown command: ${command}\n\n${HELP}`)
}

main().catch(error => {
  console.error(`devlog: ${error.message}`)
  process.exitCode = 1
})
