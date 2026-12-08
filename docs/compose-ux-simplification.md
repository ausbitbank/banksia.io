# Composer UX: simplification blueprint

Status: research + phase 1 implemented in `src/pages/compose.vue`.

## Why this exists

`/compose` grew into a kitchen-sink surface: an 7,800-line page with eight
stacked sidebar cards, more than fifteen dialogs, and every advanced control
visible at once. The writing surface competes with the settings around it. New
writers do not know where to start, while experienced creators have to scan a
long column to find the one switch they need.

The goal is not fewer capabilities. Every existing action stays available. The
change is about **when** it appears: start with the words and the publish
decision, then reveal the rest in context.

### The three jobs

| User | Primary job | What gets in the way today |
| --- | --- | --- |
| Mainstream, non-technical writer | "Write a post and publish it." | Ten checklist rows, six settings cards and Hive vocabulary are visible before the first sentence. |
| Technical / power author | "Control the post exactly." | The controls they want are buried in a flat stack with no grouping, ordering or memory. |
| Creator selling paid content | "Write a public teaser and a members-only part." | Paywall setup is one card among eight and the important state (locked, size, tier) is mixed with unrelated fields. |

## What the competition does

| Product | Strength worth borrowing | Weakness to avoid |
| --- | --- | --- |
| **Substack** | The editor is almost empty while writing. Publish is a single primary action in the top-right, and paywalls are placed **inside the post** at the point of the split. | Little structural help for long-form formatting. |
| **Medium** | Story-first canvas: title, body, publish. Tags and extras are secondary and discovered late. | Settings are so hidden that authors miss them. |
| **Ghost** | Thorough post settings and a stable editor/settings split. | The all-visible settings sidebar is repeatedly criticised as dense; it optimises for editors, not first-time writers. |
| **beehiiv** | Clear "write → audience → publish" phases and strong preview affordances. | Feature-rich sidebars can still feel like a dashboard inside the editor. |
| **PeakD** | Deep Hive-native publishing (beneficiaries, community, payout) with a familiar Hive vocabulary. | Power-user density from the first screen. |
| **Ecency** | Compact compose flows and mobile-first reach improvements. | Settings still compete with the text for attention. |
| **Patreon** | Tier framing is explicit and member value is described in the creator's words. | Membership setup lives outside the piece being written. |

Common lesson: the best writing products keep **one primary action** and **one
current decision** in view. Advanced publishing controls are grouped and
deferred, not deleted. Paid content works best when the split is authored in the
body and the access decision is visible beside it.

## Design principles for Banksia

1. **Words first.** On load the writer sees a title, a body and a short rail.
   Nothing else is required to start.
2. **One primary action.** "Review and publish" is the only filled button in
   the rail. Everything else is flat, outlined or a switch.
3. **Progressive disclosure with descriptive labels.** Sections say what they
   contain ("Post settings", "Members-only content", "Rewards"), never a vague
   "Advanced".
4. **Keep blocking state visible.** Errors and warnings stay in the Publish
   panel. Passing checks collapse; failures never do.
5. **Paywall at the point of intent.** The members-only switch lives beside
   publishing, and the lock line stays in the body. The passphrase, tier
   sections and size meter appear only once the feature is on.
6. **Reversible and local-first.** Drafts, prefs and warnings keep their
   existing storage keys. No new network dependency.
7. **Native affordances over invented ones.** Quasar controls, native
   `<details>` and existing dialogs are reused.

## Information architecture

### Header

- Title and one-line purpose.
- Save state, drafts shortcut, New draft, Save.
- The header stays quiet; it is not another toolbar.

### Writing canvas (left column)

- The title is a large, near-borderless field, not a boxed form input.
- The Markdown/Visual/Split/Preview switch, history, templates, fullscreen and
  editor settings remain in the editor toolbar.
- The URL slug moves into a collapsed "Edit URL" disclosure. The resolved slug
  is still readable without opening it.
- Word/byte guidance, dictation and grammar stay in the footer and toolbar.

### Right rail (three panels)

A sticky segmented control switches the rail without navigating away.

**Publish** (default)

1. Readiness status and the single primary button.
2. Checklist: errors and warnings first; passing checks collapse into
   "N checks passed". Dismiss/restore behaviour is unchanged.
3. Reminder.
4. Members-only content. Off is a one-line switch. On reveals the existing lock
   control, passphrase, size meter, tier sections, member preview and advanced
   format options.
5. Hive Open Market product. Off is a one-line switch. On reveals the existing
   `ProductFields` panel.

**Settings**

- Destination: community, tags, reblog.
- Presentation: cover, description, author, language, AI disclosure, countdown,
  portfolio, collection.
- Rewards: beneficiaries, payout split, advanced reward settings.
- Cross-post attribution.

**Drafts**

- Active/archived, search, sort, list actions, export/import, clear all.
- Templates remain available from the editor toolbar.

### Dialogs

All existing dialogs (upload, cover, review, editor settings, history,
templates, snippets, reminders, vault preview, rename, discard, leave) keep
their accessible names and behaviour.

## Phase 1 shipped

- Added the sticky Publish / Settings / Drafts rail switch.
- Default view is Publish; writing and publishing no longer share a screen with
  eight settings cards.
- Split the checklist into attention items and a collapsed "checks passed"
  list.
- Promoted Drafts to a named panel and added a header shortcut that reveals it.
- Moved templates to the editor toolbar.
- Collapsed the URL slug into a disclosure and enlarged the title field.
- Kept every label, class, storage key, dialog and publish path used by the
  app and the e2e suite.

## Next phases

1. **Inline paywall affordance.** Show a subtle "Paid part starts here" divider
   in the Write surface itself, not only as a marker line.
2. **Audience presets.** Remember "My blog + 3 tags", "community + reblog" and
   apply them in one click. Reuse `composerPrefs`.
3. **First-run templates.** Offer a three-card choice (post, tutorial, paid
   post) before the empty editor, dismissible and local.
4. **Mobile publish bar.** Keep "Review and publish" reachable with one thumb
   once a draft is ready.
5. **Command palette for power users.** `Ctrl/⌘ K` for "beneficiaries",
   "cover", "language", "cross-post", preserving discoverability without
   growing the default view again.
6. **Evidence.** Track time-to-first-word, publish completion and settings-panel
   opens; run five non-technical writer sessions before changing the defaults
   again.

## Risks and mitigations

| Risk | Mitigation |
| --- | --- |
| People miss paid controls because the default tab is Publish. | The members-only and product switches live in Publish, and the Publish tab shows their current state. |
| Tabs hide state and create surprise. | The switch is sticky, states are labelled, and tab choice is not persisted across drafts. |
| Collapsing passing checks hides reassurance. | The collapse summary always reports the count and can be opened in one click. |
| e2e coverage couples to old placement. | Selectors and accessible names are preserved; tests add one explicit panel-open step where a control moved. |
| Another settings dump returns over time. | New controls must belong to one of the named sections and be collapsed when off. |

## Verification

- `bun run lint`
- `bun run test:affected`
- Targeted e2e: `actions.spec.js`, `vault.spec.js`, `polish.spec.js`,
  `a11y.spec.js`, `dictation-grammar.spec.js`
- Render check at 1440px and 390px: no horizontal overflow, one h1, keyboard
  reachable tabs, axe clean.
