#!/usr/bin/env node
// Publish a condensed, user-facing changelog with each production build.
//
// The About page already compares the running build with /version.json. This
// script adds /changelog.json so the same panel can answer "what changed?"
// without a runtime call to GitHub. Only conventional feat/fix/perf commits are
// kept; docs, CI, tests, chores, refactors and infrastructure-only areas are
// noise in a public changelog.
//
// Usage: node scripts/changelog.mjs [dist-directory]

import { execFileSync } from 'node:child_process'
import { writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gitShortSha } from './build-commit.mjs'

export const CHANGELOG_VERSION = 1
export const CHANGELOG_LIMIT = 18
// Scan more than we publish because docs/test/CI commits are filtered out.
export const CHANGELOG_SCAN_LIMIT = 400
export const CHANGELOG_FILE = 'changelog.json'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const KIND_BY_TYPE = new Map([
  ['feat', 'new'],
  ['fix', 'fixed'],
  ['perf', 'faster']
])

const SKIP_SCOPES = new Set([
  'build',
  'ci',
  'deps',
  'deploy',
  'docs',
  'e2e',
  'release',
  'test',
  'tests'
])

// Performance work that talks about budgets and fixtures is build plumbing,
// not a visible speed-up. Keep it off the public changelog.
const INTERNAL_SUMMARY = /\b(budget|budgets|fixtures?|lockfile|node_modules)\b/i

const AREA_ALIASES = new Map([
  ['nginx', 'routing']
])

const CONVENTIONAL = /^(?<type>[a-z]+)(?:\((?<scope>[^)]+)\))?!?:\s+(?<summary>.+)$/i

/** Turn a conventional commit subject into a public changelog entry. */
export function parseCommitSubject (subject) {
  const value = String(subject || '').trim()
  const match = CONVENTIONAL.exec(value)
  if (!match) return null

  const kind = KIND_BY_TYPE.get(match.groups.type.toLowerCase())
  if (!kind) return null

  const rawArea = (match.groups.scope || '').trim().toLowerCase()
  if (rawArea && SKIP_SCOPES.has(rawArea)) return null
  const area = AREA_ALIASES.get(rawArea) || rawArea

  const summary = cleanSummary(match.groups.summary)
  if (!summary || INTERNAL_SUMMARY.test(summary)) return null

  return { kind, area, summary }
}

/** Strip PR references and leading lower-case noise; keep the wording. */
export function cleanSummary (summary) {
  return String(summary || '')
    .replace(/\s*\(#\d+\)\.?\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[a-z]/, character => character.toUpperCase())
}

/** Collect the newest user-facing commits, newest first. */
export function collectChangelog ({
  limit = CHANGELOG_LIMIT,
  scanLimit = CHANGELOG_SCAN_LIMIT,
  cwd = REPO_ROOT
} = {}) {
  const raw = execFileSync(
    'git',
    ['log', '--no-merges', '-n', String(scanLimit), '--format=%H%x1f%cI%x1f%s'],
    { cwd, encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 }
  )

  const entries = []
  for (const line of raw.split('\n')) {
    if (!line) continue
    const [hash, date, subject] = line.split('\x1f')
    const parsed = parseCommitSubject(subject)
    if (!parsed) continue

    entries.push({
      hash: hash.slice(0, 12),
      date,
      ...parsed
    })
    if (entries.length >= limit) break
  }

  return entries
}

export function makeChangelog ({ entries = [], generatedAt = new Date().toISOString(), commit = '' } = {}) {
  return {
    version: CHANGELOG_VERSION,
    generatedAt,
    commit,
    entries
  }
}

export async function writeChangelog (dir, changelog) {
  await writeFile(resolve(dir, CHANGELOG_FILE), JSON.stringify(changelog, null, 2) + '\n', 'utf8')
  return changelog
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isMain) {
  const dist = resolve(process.argv[2] || 'dist/spa')
  let changelog

  try {
    changelog = makeChangelog({
      entries: collectChangelog(),
      commit: gitShortSha()
    })
  } catch (error) {
    // A deploy without git history is still a valid deploy. Publish an empty
    // file so the About page can fall back to the GitHub history link.
    console.warn(`changelog: ${error.message}; publishing an empty changelog`)
    changelog = makeChangelog({ commit: gitShortSha() })
  }

  await writeChangelog(dist, changelog)
  console.log(`Wrote ${changelog.entries.length} recent changes to ${CHANGELOG_FILE}`)
}
