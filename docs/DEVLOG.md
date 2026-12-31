# Devlog pipeline

`scripts/devlog.mjs` turns a commit range into a publishable Hive development
post, or scaffolds a feature tour for one surface. It exists so a future agent
does not start from a blank page, a `git log` dump and a screenshot folder.

The tool cannot write the final prose. It collects the evidence, proposes the
structure, captures and crops the screenshots, scaffolds the draft, and enforces
the editorial and chain limits. The agent still writes the story.

## The series

The build series is one series, not one series per account.

- Posts up to 2026-11-23 were published from `@ausbitbank`.
- Since the Banksia rebrand, publish from **`@banksia-io`** and use
  `https://banksia.io/@banksia-io/<permlink>` for new post URLs. Link the older
  posts when they are the previous update; do not rewrite or migrate them.
- `docs/devlog-posts.json` is the canonical history. Each entry records the
  `type` (`devlog` or `tour`) and the publishing `account`. The next range
  devlog links the previous **devlog**, never an unrelated feature tour.
- `docs/blog/` and `.devlog/` are gitignored local working data. A markdown
  file in `docs/blog/` is not published history until `docs/devlog-posts.json`
  has an entry for its slug; `check` reports whether the slug is recorded.
  `tour-front-page.md` and `tour-theme-packs.md` were never recorded (their
  features are covered by the 2026-12-09 range devlog), so they remain local
  reference drafts and must not be added to the history by hand.
- A cross-post from `@ausbitbank` should be a short pointer to the Banksia post,
  not a second full copy. Two full copies split the comments and the search
  result.
- Range devlogs are tagged `devlog-<slug>`. Feature tours are tagged
  `tour-<slug>` or not tagged at all. Never give a tour a `devlog-*` tag: the
  next `collect` uses the newest `devlog-*` tag as the start of its range.

## Who the post is for

Every post has to satisfy four readers at once:

1. **The non-technical Hive user.** They want to know what changed, why it is
   useful and how to try it. Open with the user-visible change, not the
   implementation. Use a concrete example or a number.
2. **The technical reader.** They want the real detail. Give each section one
   short **Under the hood** line and link the full workstream document.
3. **The contributor.** Anyone who filed an issue, opened a PR, reviewed a PR,
   commented with a reproduction or helped in any other way gets named.
4. **The chain.** A Hive comment body is capped at **65,535 bytes**. The preview
   description is capped at **120 characters**. Images are URLs, not base64.
   Aim for 15–30 KB with at most 8 images total (the hero poster counts),
   at most 2 images per section.

## Two formats

### Range devlog

A time-boxed release note. It answers "what changed since last time, and what
should I try first?" It is a briefing, not a manual.

- Cadence follows shipped work, not a calendar. Publish a range devlog when
  there are 3–5 user-visible changes worth showing; wait when there is less,
  split into a feature tour or two posts when a batch is too large, and never
  publish one per commit burst. A quiet week is not a reason to pad a post.
- Budget: **3–5 main sections**, 900–2,600 words (target 1,800), **15–30 KB**,
  at most 8 images total and 2 per section, and at most 9 H2 headings including
  the closing blocks. The 65 KB chain limit is a rail, not a target.
- **Hero video:** every range devlog opens with a 30-second recap video above
  the short version. This is a standing requirement, not an optional extra.
  `draft` scaffolds the block and `check --strict` fails without it. See
  [Hero video](#hero-video).
- Every section ends with a route and one short **Under the hood** line.
- Small fixes go in **Also shipped**, not in their own section.
- One story, once. If a published post already showed the feature, do not give
  it a new headline section or repeat the tour: link the earlier post and write
  only the new delta.
- A section that needs more than about 350 words, more than two screenshots, or
  a step-by-step explanation is a feature tour wearing a devlog costume.

### Feature tour

A guided walkthrough of one feature or one page. It answers "how do I use this,
why is it useful, and how do I get there?" It should still make sense in three
months, when the range update is stale.

- Publish when the feature ships, or in the days after the range devlog that
  mentions it. The tour owns the walkthrough; a later devlog links it rather
  than re-explaining it.
- Budget: **1 feature**, 650–1,900 words (target 1,300), **12–22 KB**,
  5–8 screenshots (at most 10 and 3 per section), one screenshot per step.
- Required blocks: the short version, who it is for, how to get there, a
  walkthrough, why it works this way, limits and status, and a feedback link.
- Link the workstream document and the latest range devlog at the end.

### Choosing the format

| Signal | Range devlog | Feature tour |
| --- | --- | --- |
| New page, new route or a multi-step flow | Short mention + link | **Tour** |
| Money, keys, identity, moderation or privacy model | Short mention + link | **Tour** |
| Needs more than ~350 words to explain | Link only | **Tour** |
| Needs more than two screenshots | One representative shot | **Tour** |
| Small change to an existing page | **Section** | Too small |
| Performance, refactor, dependency or CI work | **Also shipped** or omit | No |
| Bug fix with a visible outcome | **Also shipped** | Only if it is a regression story |
| A rebrand or a new product surface | A short framing post | **Tour first, then the range update** |

Rules of thumb:

- One range devlog links at most **two** feature tours. If more than two
  features deserve a tour, stagger the tours across the week.
- For a launch-level change (rebrand, accounts, payments, moderation), publish
  the tour first or on the same day. The range devlog then becomes a short
  "what else shipped" update.
- Do not split a feature into a tour and a devlog section that repeat each
  other. The devlog gives the two-sentence version and the link; the tour owns
  the detail.
- Every post is checked against every other post in `docs/blog/`, whether or
  not it has a history entry. Before drafting, run `check --strict`: the repeat
  gate flags a title, a non-generic section heading that repeats a heading or
  tour title, near-identical section phrasing, reused screenshot alt text or
  captions, an **Also shipped** entry naming a feature that already had its own
  story, or an overlapping commit range. Rewrite the new delta, link the
  earlier post, or move the story to one place. Recurring headings (`Also
  shipped`, `Thanks`, `What's next`, the poll) are ignored as headings, but
  their repeated feature entries are still checked.
- Each feature has one canonical story: its tour or its launch/range section.
  A later post may link to it and report only what changed since.

### Launch notes are a third format

A paid service gets a **launch note**, not a devlog. It is close to a product
listing: availability, price and billing, what you get, what it is **not**, how
to start, limits and fair use, privacy, and cancellation. Keep it under about
900 words and link the feature tour for the walkthrough.

The custom-domain and managed-relay posts are launch notes. Existing examples
live in [`docs/promotion/`](promotion/). They are not part of the build series,
they do not get a `devlog-*` tag, and the next range devlog should not link one
as "last time". Link the tour or the product page instead.

## AI usage disclosure

Every post in the build series is drafted and edited with AI help, so every post
must declare it. The declaration lives in two places:

- a visible **AI usage:** line in the body, so readers on any Hive front end see
  it;
- `json_metadata.ai_tools` on chain, which drives the AI badge in Banksia.

`draft` scaffolds the visible line. `check --strict` fails without it.
`scripts/publish-devlog-posts.mjs` builds `ai_tools` from the `aiTools` field in
`.devlog/<slug>/meta.json` (with the legacy override list for older posts;
default: `post_draft`, `writing_edit`, `research`) and will not publish without
the visible line: a new post is refused, and an edit appends the line and adds
the missing `ai_tools` field. If the actual usage differs, change that post's
`aiTools` list; do not remove the disclosure.

## Worked example: the 27 November – 1 December range

This range is 307 commits across 835 files. It should not be one post. A
sensible split:

- **Range devlog — "A blog that is yours".** Three main sections: blogs plus
  custom domains, Vault, and the platform/reliability work. **Also shipped**:
  the shop, moderation changes and the smaller fixes. Link the first two tours.
- **Tour 1 — "Your blog, on your domain".** Publish first. `/customise/blog`,
  `/blogs`, `/domains` and a blog host. Themes, layouts, sections, custom CSS,
  DNS, billing and the limits.
- **Tour 2 — "Members-only writing with Vault".** Publish a few days later.
  Creator setup, reader unlock, the key model, the relay and cancellation.
- **Tour 3 — "A shop on your blog".** Publish later, or fold the storefront
  into the blog tour. The devlog links at most two tours, so this one waits for
  its own slot.

The split is the point: the devlog stays a 10-minute read, and each tour gets
enough room to show the actual steps. This is an example, not a promise of
dates.

## The devlog template

```md
# <Outcome a reader would repeat, not a commit count>
*Build update for <start> to <end>.*

Last time: [<previous devlog title>](<url>).

<Two short paragraphs. What can the reader do now? Why does it matter? One
concrete number is enough.>

**Status:** Live / Preview / Not yet deployed. <One sentence of honesty.>

**Try it:** [banksia.io](https://banksia.io). **Feedback:** [open an issue](...).

[![<Specific alt text for the 30-second recap>](<https://files.banksia.io/...-poster-720.png>)](<https://files.banksia.io/...-720.mp4>)

The short version:

- **<Section title>.** <One line, ideally under 15 words.>
- **<Section title>.** <One line.>
- **<Section title>.** <One line.>

---

## <Outcome headline>

![<Specific alt text>](<https://files.banksia.io/...>)
*<Caption that adds context; do not repeat the alt text.>*

<Two or three short paragraphs. Lead with the user-visible change, then the
one detail or number that proves it.>

**Try it:** [/route](https://banksia.io/route) · [/another-route](...).

**Under the hood:** [W84](...) — <one sentence, at most two links.>

---

## <Next outcome headline>

...

## Also shipped

- **<Small change>.** <One line.> [#<issue>](...)
- **<Small change>.** <One line.>

## Thanks

<2–4 sentences. Name the people whose reports changed the work.>

## What's next

- <Concrete next step.>
- <Concrete next step.>
- <Concrete next step.>

**AI usage:** This post was drafted and edited with AI assistance, including
research across the changelog and workstream docs. Screenshots are captures of
the running app, not generated images.

The code is open source at [github.com/ausbitbank/banksia.io](...).

## What should we build next?

**<Question about this range's work, ending in ?>** Vote below — one account,
one vote.

Questions, bug reports and feature arguments happen in the [Banksia Discord](https://discord.gg/wBVFKaGEuk). Come say hi.
```

The poll is an on-chain Hive Open Polls question, not a UI-only widget. The
draft writes the prompt, `.devlog/<slug>/poll.json` carries the definition, and
`scripts/publish-devlog-posts.mjs` merges it into `json_metadata` so the poll
survives on other front ends. The heading is `## What should we build next?`;
the legacy `## This week's poll` heading is still accepted. Default to asking
about the range's own work: a poll about a feature nobody shipped is noise. When
the range has a seasonal or community hook, a lighter prompt tied to those
themes works too.

### What makes a good devlog

- The post opens with the **30-second hero video** (below the intro and above
  the short version). A reader who watches only the video should understand
  the three or four headline changes.
- The post finishes with a **poll** tied to this range or its seasonal theme.
  Together, the hero video and poll are the default formula now; do not wait to
  be asked for either.
- The title is an outcome. "Looks, words and sats" is better than "107 commits
  across 657 files". Put the commit and file totals in the intro or omit them.
- The first 100 words contain no implementation detail, no protocol jargon and
  no commit count. A Hive user who has never read the code should understand
  the change.
- One section = one idea. If a section needs sub-headings, it is a tour.
- Paragraphs are short: aim for 60–90 words, never more than 110.
- Every section has a **Try it** line with a real route or click path.
- The **Under the hood** line is one sentence and at most two links. The full
  workstream list belongs in the workstream document, not the post.
- State the status: **Live**, **Preview** (in the build, not on the live host),
  or **Not yet deployed**. Do not say "live" without a deploy or live smoke.
- **Also shipped** is a list, not a second post. Five to eight one-line items.
- **Thanks** names handles and says what the feedback changed. It is not a
  generic "thanks to everyone".
- **What's next** is three concrete steps, never dates.
- The post **finishes with a poll** under `## What should we build next?` (the
  legacy `## This week's poll` heading is accepted). It must be the last H2, it
  must ask a question ending in `?`, and the choices must fit the post — usually
  the range's work, or a seasonal/community prompt tied to the range.
  `check --strict` fails a devlog without one.
- **Always close with the Banksia Discord invite.** It sits after the poll at the
  very bottom of the post. `check --strict` fails a post without it.
- **Never thank GitHub bots.** `@github-advanced-security`, Dependabot and friends
  are not contributors; a CodeQL fix belongs in the shipping section, not the
  thanks. Credit people only, and `check --strict` rejects bot handles.
- A `chore`, `refactor` or `fix` PR can still ship a user-visible change. Read
  `.devlog/<slug>/pr-notes.md` (PR descriptions, review bodies and inline review
  comments) before deciding what is missing; commit subjects hide the intent.

### Raising the bar

The baseline formula for a range devlog is now: hero video, outcome title,
short version, three to five sections with real screenshots, **Try it** and
**Under the hood** lines, contributor thanks, **What's next**, AI disclosure and
a closing poll. Vary the poll prompt: most weeks ask which shipped change
readers will use; seasonal weeks can ask about the themes themselves (for
example, seasonal greetings). Keep raising the bar with one or two of these per
post rather than turning every post into the same checklist:

- **Report the previous poll.** Say how the last question went and what it
  changed; it closes the loop and gives readers a reason to vote again.
- **Add one "why we chose this" note.** A short paragraph on a tradeoff or
  something deliberately not shipped builds more trust than another feature
  bullet.
- **Use one number as proof.** Lead a section with the concrete before/after or
  count (for example Home LCP 524 ms, −72%) instead of adjectives.
- **Give the reader one action.** A poll, a reply prompt or a specific thing to
  try in the first section; not every section needs one.
- **Make a vertical cut** from the hero video for Shorts/Reels when the range
  has a visual highlight. Keep the 16:9 cut as the canonical hero.
- **Ask for one question.** Invite readers to reply with what they want next;
  the best answers become the next post's **What's next** or a feature tour.

Do not add engagement mechanics that fake urgency, do not put a second poll
inside the body (the closing poll is the only Hive Open Poll), and do not let a
format extra crowd out the plain-English explanation.

## The feature tour template

```md
# Feature tour: <feature or page>
*Feature tour · <surface>*

<Hero image, only if it shows the feature better than the walkthrough.>

<Two short paragraphs. Who is this for and what problem does it solve?>

**The short version:** <One or two sentences a reader can repeat.>

**Who it is for:** <Name the reader and the task.>

**How to get there:**

1. Open [/route](https://banksia.io/route).
2. <The next click.>
3. <The first thing to try.>

## What it does

<Two or three short paragraphs. What is new, what does it replace, and what
does it deliberately not do?>

## Walkthrough

### Step 1 — <Name the step>

![<Specific alt text>](<...>)
*<What to notice in this screenshot.>*

<One short paragraph: what the reader should see and what to do next.>

### Step 2 — <Name the step>

...

## Why it works this way

<The safety, privacy, money or moderation model. This is the part that makes
the feature trustworthy.>

## Limits and status

<What is live, what is preview, what is deferred. No dates.>

## Under the hood

[W84](...) — <one sentence.>

## Try it and tell us

Start at [/route](https://banksia.io/route). If something is confusing or a step
is missing, [open an issue](...) or reply to the post.

**AI usage:** This post was drafted and edited with AI assistance, including
research across the changelog and workstream docs. Screenshots are captures of
the running app, not generated images.
```

### What makes a good tour

- The reader can finish it without reading another post.
- Every step has a screenshot of the state the reader should see, not just the
  landing page.
- "How to get there" is literal: the URL and the first two or three clicks.
- The safety or money model is explained before the technical detail.
- Limits are stated plainly. A tour that hides a rough edge is a support ticket
  generator.
- The tour links the latest range devlog so a reader who arrived from search
  can find the rest of the update.

## Voice and readability

The voice is first person, plain English, dry humour, no hype. "We" is fine for
the project; "I" is fine for decisions. Do not claim something is live unless it
was deployed or explicitly verified. Do not promise dates.

- Headings are sentences a non-technical reader would understand. Avoid
  changelog voice ("implemented X", "add support for Y").
- Prefer "you can now…", "the page shows…", "the queue refuses…".
- Bold UI labels and the one claim that matters. Do not bold whole sentences or
  every noun phrase.
- Use bullets for steps and lists, not for prose that happens to have line
  breaks.
- A screenshot is not a decoration. If it does not show a distinct state, drop
  it.
- One number per section is usually enough. The intro can carry the commit and
  file totals.
- No "coming soon" unless the roadmap has the item. No dates in **What's next**.

## One post, end to end

### Range devlog

```sh
# 1. Collect the evidence for the range
node scripts/devlog.mjs collect --since 2026-11-27 --until 2026-12-01 --slug 2026-12-01

# 2. Read the brief and the machine-readable context
less .devlog/2026-12-01/brief.md
jq '.surfaces, .contributors, .suggested.sections' .devlog/2026-12-01/context.json

# 3. Capture the proposed screenshots (edit the plan first)
node scripts/devlog.mjs shots --slug 2026-12-01

# 4. Publish the images to the asset host
node scripts/devlog.mjs sync --slug 2026-12-01

# 5. Render the 30-second hero video and save its URLs in
#    .devlog/2026-12-01/video.json (see Hero video)

# 6. Scaffold the draft. Name the main sections if the score-based pick is wrong.
node scripts/devlog.mjs draft --slug 2026-12-01 --sections blog,vault,platform

# 7. Write the real post in docs/blog/2026-12-01.md
#    Replace every <!-- DEVLOG: ... --> placeholder.
#    Move any section that is too big into a tour. Keep the final poll section.

# 8. Prove that every user-visible change in the range is in a section or Also shipped
node scripts/devlog.mjs coverage --slug 2026-12-01 --strict

# 9. Validate the publishing gate: size, media, links, editorial budget, hero
#    video, final poll, coverage gaps and repeat findings
node scripts/devlog.mjs check docs/blog/2026-12-01.md --strict

# 10. Optional: put a copy of the screenshots in git. `sync` is the required step.
node scripts/devlog.mjs package --slug 2026-12-01 --amend --tag

# 11. Publishing through publish-devlog-posts.mjs records the URL automatically.
#     Record by hand only when posting another way:
node scripts/devlog.mjs record --slug 2026-12-01 \
  --url https://banksia.io/@banksia-io/... \
  --type devlog --account banksia-io
```

`coverage --strict` is the guard against a polished post that silently omits a
user-visible change. It audits every product commit (`feat`, `fix`, `perf`,
`revert`, `security` outside docs/tests) in the range: each commit needs its
scope or description reflected in the post, or an explicit written reason in
`.devlog/<slug>/coverage-skip.json`:

```json
{
  "wallet": "covered in the linked tour",
  "scope:docs": "not user-visible"
}
```

Keys are a scope, short hash, full hash or `#issue`; values are the reason.
`--skip <scope>=<why>` works inline for one run. A skip is for work deliberately
covered in a linked post or work that is not reader-facing, never for work the
post forgot. `check --strict` runs the same audit whenever `context.json`
exists, so a gap fails the publishing gate.

### Feature tour

```sh
# 1. Scaffold the tour context from a surface
node scripts/devlog.mjs tour --surface blog --slug tour-blog

# 2. Read the brief
less .devlog/tour-blog/brief.md

# 3. Edit .devlog/tour-blog/shots.json, then capture the steps
node scripts/devlog.mjs shots --slug tour-blog

# 4. Publish the images
node scripts/devlog.mjs sync --slug tour-blog

# 5. Scaffold the tour
node scripts/devlog.mjs draft --slug tour-blog --type tour

# 6. Write the real post in docs/blog/tour-blog.md

# 7. Validate the tour budget and links
node scripts/devlog.mjs check docs/blog/tour-blog.md --type tour --strict

# 8. Optional: put a copy of the screenshots in git. `sync` is the required step.
node scripts/devlog.mjs package --slug tour-blog --type tour --amend --tag

# 9. Publishing through publish-devlog-posts.mjs records it automatically.
#    Record by hand only when posting another way:
node scripts/devlog.mjs record --slug tour-blog \
  --url https://banksia.io/@banksia-io/... \
  --type tour --account banksia-io
```

`bun run devlog -- help` is equivalent. The working directory `.devlog/` is
ignored by git. The draft is **not** committed. Only
`docs/screenshots/devlog/<slug>/` is packaged.

## Range selection

Prefer tags over dates. After publishing a range devlog, create a `devlog-*`
tag:

```sh
git tag devlog-2026-12-01
```

The next `collect` with no range uses the newest `devlog-*` tag and collects
everything after it. That is the regular update workflow. The tag belongs on
the last commit that the post actually covers, not on a later screenshot or
housekeeping commit. A feature tour must not use a `devlog-*` tag.

Explicit ranges:

```sh
# Date range, inclusive
node scripts/devlog.mjs collect --since 2026-11-27 --until 2026-12-01

# Commit range
node scripts/devlog.mjs collect --from 70c28f4 --to HEAD

# Last N days
node scripts/devlog.mjs collect --last 3
```

Date-only values are expanded to local midnight, which avoids git's surprising
date-only timezone parsing. The tool derives the diff base from the first
commit's parent, so `+insertions / −deletions` match the actual range.

## What `collect` produces

| File | Use |
| --- | --- |
| `.devlog/<slug>/brief.md` | The human evidence pack. Read this first. |
| `.devlog/<slug>/context.json` | Commits, files, surfaces, workstreams, issues, PRs, contributors, metrics, scored sections. |
| `.devlog/<slug>/pr-notes.md` | PR descriptions, review bodies and inline review comments. Read before coverage. |
| `.devlog/<slug>/meta.json` | Suggested title, 120-char description, tags and poll. |
| `.devlog/<slug>/poll.json` | Hive Open Polls definition merged into `json_metadata` at publish. |
| `.devlog/<slug>/shots.json` | Editable screenshot plan. |
| `.devlog/<slug>/praise.md` | Ready-to-paste contributor paragraph. |
| `docs/devlog-posts.json` | Published-post history and the previous-post link. |

`draft` selects the **five highest-scoring sections** by default and puts the
rest in **Also shipped**. Use `--sections blog,vault,platform` to name the main
sections yourself, `--max-sections 3` for a quiet week, or `--all-sections` only
for an exceptional round-up. The score is a hint, not an editor: broad surfaces
such as `platform` can outrank a more interesting feature. If a selected section
is still too big, that is the signal to split it into a feature tour.

## What `tour` produces

| File | Use |
| --- | --- |
| `.devlog/<slug>/brief.md` | Surface routes, workstreams, screenshot plan and writing rules. |
| `.devlog/<slug>/tour.json` | Machine-readable surface context. |
| `.devlog/<slug>/meta.json` | Title, description and tags. |
| `.devlog/<slug>/shots.json` | Editable screenshot plan for the walkthrough. |

`tour --surface <key>` uses the same `SURFACES` map as `collect`. If the
surface has no screenshot recipes, add one to `SHOT_RECIPES` first. The tour
draft reads `tour.json`, not `context.json`.

### Surfaces

`collect` maps changed files and commit scopes to product surfaces: wrapped,
theme, home, post, compose, search, communities, account, join, moderation,
blog, shop, vault, domains, wallet, connections, delegations, witnesses,
proposals, nodes, magi, markets, lightning, blocks and platform. A surface with
no changed files is dropped.

For each surface the brief gives you:

- the commits that touched it;
- the files that changed;
- the workstream documents it maps to;
- the issues referenced by those commits;
- candidate facts and a suggested screenshot set.

When a new page or product surface becomes a regular part of the product, add
it to `SURFACES` and `SECTIONS` before the next collection. A surface that is
missing from the map is invisible to the tool and usually becomes a rushed,
under-sourced section in the post.

### Workstreams

Every `docs/workstreams/W*.md` with a date in the range, or referenced by a
commit, is parsed for its title, status, scope, headings, verification section
and test counts. Use the scope paragraph for the plain-English explanation and
the verification section for numbers. Always link the full document in the
post.

### Contributors

The tool reads GitHub issues and PRs created or closed/merged in the range,
plus issue comments and PR reviews. It combines those with git commit authors,
excludes `ausbitbank`, bots and deleted accounts, and ranks by contribution.
`praise.md` contains a ready-to-paste sentence. Adjust the wording, but do not
drop the handles. The thanks section should name the people whose reports
changed the work, with issue ranges where possible.

`--no-comments` skips the per-issue comment lookups. `--no-github` skips GitHub
entirely for an offline run.

### Numbers

`--tests` runs the unit suite and records the live count. Without it, the tool
uses the highest test count found in the relevant workstream verification
sections. Perf comes from `docs/performance/latest.json`, with deltas against
the first entry in `history.jsonl`.

Use numbers selectively. One number per section is usually enough. The intro
can carry the commit/file total and the test count; the title should not.

## Screenshots

### The plan

`shots.json` is intentionally editable. Each entry selects a recipe and can
override the route, alt text, caption, crop, actions or viewport. A feature tour
plan is generated by `tour`; a range plan is generated by `collect`.

```json
{
  "slug": "2026-12-01",
  "baseUrl": "http://127.0.0.1:4173",
  "output": "docs/screenshots/devlog/2026-12-01",
  "vars": {
    "account": "ausbitbank",
    "post": "@worldmappin/travel-digest-3105",
    "block": "111823900",
    "search": "Steem Hostile Takeover"
  },
  "shots": [
    { "recipe": "home", "surface": "home", "enabled": true },
    { "recipe": "wallet", "surface": "wallet", "enabled": true,
      "alt": "The rebuilt wallet portfolio" }
  ]
}
```

`shots` starts `dist/spa` itself if nothing is listening on the base URL. Pass
`--build` to rebuild first. Pass `--only home,wallet` to re-shoot one or two
recipes. `--recipe` is not needed; edit `enabled` or use `--only`. The default
`account` variable is `ausbitbank` because it has the most useful demo data;
that is a screenshot detail, not the publishing account.

Capture behaviour:

- Chromium, 1440×1100 by default, `deviceScaleFactor: 1`, reduced motion.
- Waits for live data with `waitMs`, then `waitForText` if supplied.
- Runs a small action language: `clickRole`, `clickText`, `clickSelector`,
  `fill`, `type`, `scrollY`, `scrollToText`, `scrollToSelector`,
  `wheelSelector`, `waitMs`, `waitForText`, `press`.
- Crops with Playwright's `clip`, so ImageMagick is not required for capture.
- Writes `NN-<recipe>.png` plus `shots-results.json` and a contact sheet.
- Records dimensions, bytes and SHA-256.

### Cropping rules

The goal is the feature, not the browser.

- Remove the global header, footer and account profile banner unless they are
  the point of the shot.
- Crop to **1280px wide** on desktop. Tall widgets may need a taller viewport
  and a taller crop; the content browser is 1280×1350.
- Start at the page heading or the relevant panel. Do not include a large empty
  gap.
- One feature per shot. Do not repeat the same screen with a different scroll
  position unless the second view shows a distinct feature.
- Leave enough context that a reader can tell what they are looking at.
- Write alt text as a sentence. The caption is optional and should add
  information, not restate the alt text.
- If a crop would cut a panel mid-word, move the scroll position, not the crop
  edge.
- Prefer a 1280px-wide crop of a 1440px viewport. The 80px side margins are
  usually empty.

### Screenshot count by format

| Format | Images | Rule |
| --- | --- | --- |
| Range devlog | 3–8 | One or two per main section; no gallery. |
| Feature tour | 5–8 | One per walkthrough step; a hero only if it adds. |

### Recipes

`node scripts/devlog.mjs recipes` lists the built-in recipes. They cover the
surfaces that existed at the time of writing: home, content browser, dashboard
editor, widget library, post, quick look, composer, search, communities,
account, join, moderation, blog, shop, vault, domains, wallet, wallet
Lightning/Magi, connections, witnesses, witness analytics, proposals, proposal
analytics, markets, internal market, HBD, nodes Magi, Magi contract, Lightning,
block and mobile home.

Add a recipe in `scripts/lib/devlog/config.mjs` when a new surface becomes
important. Keep the default crop honest; the plan can override it per post.
Wrapped and seasonal theme coverage use `wrapped-cover`, `wrapped-share` and
`appearance-seasonal`.

## Hero video

Two different videos exist; do not confuse them:

- **Product tour** — `docs/media/tour/`, rendered to `banksia-tour.mp4`
  (37.5 seconds, 1920×1080). It lives in the README and feature-tour posts.
- **Devlog hero recap** — the 30-second promo cut that opens every range
  devlog. Use the dated names `banksia-devlog-<slug>-30s.mp4` (1080p master),
  `banksia-devlog-<slug>-30s-720.mp4` (Hive delivery, keep it under ~4 MB) and
  `banksia-devlog-<slug>-30s-poster-720.png`. The 2026-12-13 post uses the
  older shared names `banksia-devlog-30s*.mp4`; do not overwrite them.

Build the recap from real captures of the running app (the post's screenshots
plus any extra app clips), not stock footage or generated UI. An 8-scene,
30-second rhythm works: a two-second brand hook, six short feature beats, and a
three-second end card with `banksia.io` and the Discord invite. Each beat has a
short title on screen, the real screen behind it, and no voiceover required.
Render with HyperFrames in a dated source directory under `docs/media/` (for
example `docs/media/devlog-<slug>/`), so the cut is reproducible.

```bash
# inside the HyperFrames project
npx --yes hyperframes@0.10.40 check
npx --yes hyperframes@0.10.40 render --quality looks -o ../banksia-devlog-2026-12-18-30s.mp4
ffmpeg -y -i ../banksia-devlog-2026-12-18-30s.mp4 -vf scale=1280:720 \
  -c:v libx264 -crf 21 -preset medium -movflags +faststart \
  ../banksia-devlog-2026-12-18-30s-720.mp4
ffmpeg -y -ss 2 -i ../banksia-devlog-2026-12-18-30s-720.mp4 -frames:v 1 \
  ../banksia-devlog-2026-12-18-30s-poster-720.png
```

Upload the MP4 and poster to the asset host after rendering:

```bash
rsync -a --chmod=F644 docs/screenshots/devlog/promo/banksia-devlog-<slug>-30s-720.mp4 \
  docs/screenshots/devlog/promo/banksia-devlog-<slug>-30s-poster-720.png \
  "$BANKSIA_ASSET_HOST:/var/www/files.banksia.io/docs/screenshots/devlog/promo/"
curl -I https://files.banksia.io/docs/screenshots/devlog/promo/banksia-devlog-<slug>-30s-720.mp4
```

Publish the 720p MP4 with the poster linked as a thumbnail, not an inline
`<video>` tag (Hive front ends differ in what they allow):

```md
[![A 30-second recap of Banksia: Hive Wrapped, seasonal themes, Unvote and faster pages](https://files.banksia.io/docs/screenshots/devlog/promo/banksia-devlog-<slug>-30s-poster-720.png)](https://files.banksia.io/docs/screenshots/devlog/promo/banksia-devlog-<slug>-30s-720.mp4)
```

Save the URLs in `.devlog/<slug>/video.json`:

```json
{
  "src": "https://files.banksia.io/docs/screenshots/devlog/promo/banksia-devlog-2026-12-18-30s-720.mp4",
  "poster": "https://files.banksia.io/docs/screenshots/devlog/promo/banksia-devlog-2026-12-18-30s-poster-720.png",
  "alt": "A 30-second recap of Banksia: Hive Wrapped, seasonal themes, Unvote and faster pages"
}
```

`draft` reads `video.json` (or `--video`, `--poster` and `--video-alt`) and
places the block above **The short version**. If nothing is supplied, the draft
keeps a visible `<!-- DEVLOG: Add the 30-second recap video ... -->`
placeholder, and `check --strict` fails until a real poster/video link exists.

## Writing the draft

`draft` writes a scaffold with:

- the title, date range, previous-post link, status placeholder and stats;
- a five-item short version selected from the highest-scoring sections;
- one H2 per primary section, in the editorial order;
- the selected screenshots with alt text and captions;
- a **Try it** route and an **Under the hood** line with at most two links;
- an **Also shipped** list for the remaining sections;
- the contributor paragraph and touched issues;
- a **What's next** placeholder and closing links.

For a tour, `draft --type tour` writes the feature-tour scaffold instead: the
short version, who it is for, how to get there, a step per screenshot, why it
works this way, limits and status, and the workstream link.

Then the agent replaces the placeholders. The scaffold is not the post.

## Validation

`check` fails on:

- body over 65,535 bytes;
- missing local images, or a hero video/poster that is present but missing on
  disk;
- missing workstream documents;
- descriptions over 120 characters;
- more than five tags;
- invalid `poll.json`.

`--strict` is the publishing gate and also fails on:

- word count or H2 count outside the format budget;
- too many images overall or in one section;
- more than two links in an **Under the hood** line;
- leftover `<!-- DEVLOG: ... -->` comments or placeholder text: case-insensitive
  `TODO`, `TBD`, `FIXME`, `XXX`, `placeholder` or lorem ipsum, bracketed markers
  such as `[TODO]`, or the scaffold's `_Write the user-visible change…_`
  sentence;
- a missing **AI usage:** disclosure;
- a missing devlog **Try it** line, hero video (above the first section and
  "The short version"), final poll with a question, or closing Discord invite;
- uncovered user-visible commits when `context.json` exists;
- repeat findings: a title, non-generic heading, near-identical section or
  overlapping commit range already published, or bot handles in **Thanks**.

Tour checks read `src/router/routes.js`: a `banksia.io` link that uses an old
redirect path or an unknown route warns normally and fails under `--strict`.

Run without `--strict` first for advisory warnings; run with `--strict` before
publishing. `publish-devlog-posts.mjs` runs it automatically and refuses to
broadcast a failing post.

The coverage checklist is written to `.devlog/<slug>/coverage.md` and
`coverage.json`. `coverage --strict` is still useful for seeing the per-commit
detail before `check`. Use a skip only for work deliberately covered in a linked
post or not user-facing.

The repeat gate compares the draft against every published post in
`docs/devlog-posts.json` (when `docs/blog/<slug>.md` exists):

- identical or heavily overlapping titles;
- a non-generic H2 heading already used in a published post;
- a section whose wording overlaps a published section at 32% of 5-word
  phrases (minimum 10 shared phrases);
- a commit range that starts inside or overlaps a published post's range.

When it fires, do not tweak synonyms to get past it. Link the earlier post,
write only the new delta, move the detail to a tour once, or omit the rehash.

The check does not prove the prose is good. Read it once for tone: does the
first paragraph make sense to someone who has never used Hive? Does every
technical claim have a link? Could a reader find the feature from the **Try it**
line?

## Publishing

`package` stages **only** the screenshot directory and commits it. It never
commits `.devlog/` or `docs/blog/`. `--amend` folds the images into the current
local commit; `--tag` creates `devlog-<slug>` for a range devlog and
`tour-<slug>` for a tour; `--push` is explicit and pushes both the commit and
the tag.

For a range devlog, `--tag` points the tag at the **range head** from
`context.json`, not at the screenshot commit. If the post is published before
the screenshots are committed, tagging `HEAD` would skip every code commit made
in between on the next `collect`. Pass `--tag-target <commit>` only when the
range head needs to be overridden. A tour is tagged at `HEAD` or not tagged.

If an older `devlog-*` tag was placed on a screenshot commit, run the next
`collect` with an explicit `--from <range-head>` once, or move the tag
deliberately. Do not force-push a tag without checking who else uses it.

Images resolve from the asset host, whose docroot mirrors the repository path:

```
https://files.banksia.io/docs/screenshots/devlog/<slug>/
```

Upload them after capturing and before publishing:

```sh
node scripts/devlog.mjs sync --slug 2026-12-01
```

`sync` rsyncs the slug directory to `$BANKSIA_ASSET_HOST` and then `HEAD`s every URL,
so a missing or unreadable file fails the command instead of shipping a broken
post. `--dry-run` prints the rsync, `--no-verify` skips the URL check. The vhost
is `deploy/nginx/files.banksia.io.conf`. The GitHub copies stay in the
repository for comparison, but the published post embeds the asset host.

`check` maps both the `files.banksia.io` URLs and the older
`raw.githubusercontent.com` forms back to local files, so drafts written before
the move still validate.

After proof-reading and posting through the publisher, the history entry is
written automatically. The publisher still expects a `devlog-<slug>` or
`tour-<slug>` tag for range selection; create and push it as usual:

```sh
git tag devlog-2026-12-01
git push origin refs/tags/devlog-2026-12-01
```

If a post was published another way, record it manually:

```sh
node scripts/devlog.mjs record --slug 2026-12-01 \
  --url https://banksia.io/@banksia-io/... \
  --type devlog --account banksia-io
```

`docs/devlog-posts.json` is the published-post history and the repeat gate's
source of truth. `collect` reads the newest **devlog** entry and puts a
**Last time:** link into the draft, so the next update continues the series
without anyone pasting the previous URL by hand. `record` stores the range head
as the entry's `commit` when the context still exists. The tag is the source of
truth for the commit range; the JSON is the source of truth for the public URL
and the publishing account.

### Publishing with the account posting key

`scripts/publish-devlog-posts.mjs` posts prepared files as `@banksia-io`. It is
a dry run unless `--broadcast` is passed, and it never prints the key. Prepared
posts are discovered from `.devlog/<slug>/meta.json`: a `docs/blog/<slug>.md`
that is not already in `docs/devlog-posts.json` and has a `.devlog` metadata
file. `--only <slug>` selects any specific prepared file (including legacy
posts with an override in the script).

```sh
# dry run: prints the exact comment/comment_options and metadata
node scripts/publish-devlog-posts.mjs

# broadcast one prepared post
BANKSIA_ENV_FILE=/path/to/posting.env node scripts/publish-devlog-posts.mjs --broadcast --only tour-composer-visual
```

The script reads the title from the H1 and the body from the rest of
`docs/blog/<slug>.md`; takes tags, type and AI declarations from
`.devlog/<slug>/meta.json` (with the legacy override list for older posts);
builds `json_metadata` with `app`, `format`, `tags`, `language`, `image`,
`description`, `ai_tools` and the devlog's `users`; runs `check --strict`
(editorial budgets, poll, hero video, coverage and repeat gates); checks every
image and video URL; refuses to overwrite an existing permlink unless
`--replace` is passed; verifies the key is in the account's posting authority
before broadcasting; waits out the 5-minute root-post interval; records the
published URL in `docs/devlog-posts.json`; and prints the on-chain URL.

A top-level post whose first tag is a community (`hive-<digits>`) also gets a
same-transaction `follow`/`reblog` operation, so it appears on the author's blog
as well as in the community. Use `--no-reblog` to opt out. If a post was
published before this step, backfill it with `--reblog`; already-reblogged posts
are skipped.

```sh
# backfill the community self-reblog for already-published posts
BANKSIA_ENV_FILE=/path/to/posting.env node scripts/publish-devlog-posts.mjs --reblog
```

The key comes from `HIVE_POSTING_WIF`, or from a private file named by
`HIVE_POSTING_WIF_FILE`. Prefer `BANKSIA_ENV_FILE` or `HIVE_POSTING_WIF_FILE`
pointing at a `600`-mode file outside the repository: the shared repo mount may
force `.env` to be world-readable. Never put the key in a command line, a post,
a commit or a chat message.

The post order is tours first, then the range devlog, so the devlog's tour links
resolve immediately; the tours' devlog link resolves when the devlog lands a few
minutes later.

### Editing a live post without losing manual edits

Use `--edit` to update a published post. It is a dry run unless `--broadcast`
is passed. It fetches the live body and metadata,
applies a targeted insertion, preserves `json_metadata` (except to add a missing
`ai_tools` declaration), appends the **AI usage:** line when an older post lacks
it, and refuses to remove any live image. It sends only the `comment` operation:
no `comment_options` and no duplicate reblog.

```sh
BANKSIA_ENV_FILE=/path/to/posting.env \
  node scripts/publish-devlog-posts.mjs --edit --broadcast --only 2026-12-05 \
  --insert-after "Last time: [Your blog, your members, your shop](https://banksia.io/@banksia-io/2026-12-01)." \
  --insert "This is part one of two. [Part two covers recovery, listening, markets and the witness console](https://banksia.io/@banksia-io/2026-12-05-part-two)."
```

To replace one unique phrase instead of inserting, use
`--replace-old "<old>" --replace-new "<new>"`:

```sh
BANKSIA_ENV_FILE=/path/to/posting.env \
  node scripts/publish-devlog-posts.mjs --edit --broadcast --only 2026-12-05-part-two \
  --replace-old "get-hive.blog" --replace-new 'get-hive.b\*\*g'
```

Censor a phishing domain with a real character break, not `[.]` or another
bracket form: the phishing matcher normalises bracketed dots before scanning, so
`get-hive[.]blog` still matches. `get-hive.b\*\*g` renders as `get-hive.b**g`
but no longer matches the blocked domain.

The live header image and any other manual on-chain edit survive because the
script starts from the live body. Do **not** use the local draft as the edit
body: it does not contain manual on-chain edits such as a hand-picked header
image. An old post edited through this path is backfilled with the AI usage
declaration at the same time. `--body <file>` is available for a deliberate full-body replacement, but
it still refuses to remove a live image.

## Extending the tool

Add a surface in `SURFACES` when a new page becomes a regular part of the
product. Add its workstream IDs, route templates, file patterns and default
recipes. Add a section in `SECTIONS` if it deserves its own H2. The order of
`SECTIONS` is the editorial order; `draft` ranks by commit activity inside that
order.

Add a recipe in `SHOT_RECIPES` for a new screenshot. Use `{{account}}`,
`{{post}}`, `{{block}}` and `{{search}}` for variables. Keep the default alt
text and caption specific; the agent will edit them anyway.

The module layout:

```
scripts/devlog.mjs                  CLI
scripts/lib/devlog/config.mjs       surfaces, sections, recipes, limits
scripts/lib/devlog/assets.mjs       asset URLs and static-host sync
scripts/lib/devlog/collect.mjs      git/GitHub/docs collection + brief
scripts/lib/devlog/coverage.mjs     per-commit coverage audit and skips
scripts/lib/devlog/tour.mjs         feature-tour plan and draft
scripts/lib/devlog/shots.mjs        Playwright capture, crop, manifest
scripts/lib/devlog/draft.mjs        markdown scaffold
scripts/lib/devlog/check.mjs        Hive limits, links and editorial budget
scripts/lib/devlog/history.mjs      published-post history and previous links
scripts/lib/devlog/package.mjs      screenshot commit/tag/push
scripts/lib/devlog/poll.mjs         Hive Open Polls definition and validation
scripts/lib/devlog/repeat.mjs       duplicate title/heading/section/range detection
scripts/lib/devlog/util.mjs         shared formatting and shell helpers
```

## Pre-publish checklist

- [ ] The title is an outcome, not a commit count.
- [ ] The first two paragraphs explain the change to a non-Hive reader.
- [ ] The status line is honest: live, preview or not yet deployed.
- [ ] There are 3–5 main sections in a devlog or one feature in a tour.
- [ ] Every section has a **Try it** route or click path.
- [ ] **Under the hood** is one sentence and at most two links.
- [ ] Small items are in **Also shipped**, not their own sections.
- [ ] Every screenshot shows a distinct state and has specific alt text.
- [ ] The contributors are named, with what their feedback changed.
- [ ] **What's next** has no dates.
- [ ] The body carries the **AI usage:** line.
- [ ] `json_metadata.ai_tools` matches the actual AI help (default: `post_draft`, `writing_edit`, `research`).
- [ ] The 30-second hero video is rendered from real captures, its 720p MP4 and poster are uploaded, and the video block is above the short version.
- [ ] No leftover `<!-- DEVLOG: ... -->` comments, placeholder text (`TODO`,
      `TBD`, `FIXME`, `placeholder`, lorem ipsum) or scaffold text.
- [ ] `coverage --strict` passes; every user-visible change is in a section or **Also shipped**, or explicitly skipped with a reason in `coverage-skip.json`.
- [ ] `check --strict` passes with no coverage gaps or repeat findings.
- [ ] The images are synced to `files.banksia.io`; committing them is optional.
- [ ] `record` has the right `type` and `account`.
- [ ] A range devlog got a `devlog-*` tag on the **range head**; a tour did not
      get a `devlog-*` tag.

## Copy-paste prompt for the next agent

> Read `docs/DEVLOG.md`. Decide the format first: a range devlog for several
> user-visible changes, or a feature tour for one feature that needs more than
> ~350 words or two screenshots. For a range devlog, run
> `node scripts/devlog.mjs collect` since the last `devlog-*` tag (or use the
> dates the user gives). For a tour, run
> `node scripts/devlog.mjs tour --surface <key>`. Read the brief and the
> context. Review the proposed shots, edit `shots.json` to keep only shots that
> show a distinct step, then run `shots` and `sync`. Write the post in
> `docs/blog/<slug>.md` using the scaffold: plain-English first, one **Try it**
> route and one short **Under the hood** line per section, contributor thanks
> with handles, the suggested 120-character description, and the **AI usage:**
> line. Render the 30-second hero video and embed it above the short version
> (see Hero video), and finish with the poll and Discord invite. Replace every
> `<!-- DEVLOG: ... -->` placeholder. Run `coverage --strict` before
> `check --strict`; it is the guard against a polished post that silently omits
> a whole feature cluster. Then run `check --strict`, fix the warnings, and show
> the user the draft and the image contact sheet. If editing a published post,
> use `--edit --insert-after "..." --insert "..."` so the live body, metadata
> and manual header images survive. Do not commit the draft or push without
> explicit permission.
