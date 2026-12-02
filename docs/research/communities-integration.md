# Hive Communities in Banksia: complete map, gaps and integration proposal

Research and design proposal · 2026-12-03 · status: **Phase 0 + creation MVP implemented in this worktree; not committed or deployed**

This document answers three questions:

1. What is a Hive community, exactly, and which parts of that model does Banksia
   use today?
2. What is missing or incorrect in the current integration?
3. What should we build, in what order, to make Banksia a first-class community
   client rather than a community reader?

The short answer:

- Banksia's **read side is strong**: public directory, search, shelves, account
  membership directory, community feed, merged "my communities" feed, insights,
  moderation context, composer picker, dashboard widgets and unified search.
- Banksia's **write side is almost empty**. It can subscribe and unsubscribe.
  It cannot create a community, edit one, assign roles, pin or mute a post, flag
  content, manage members, or show a moderator what needs attention.
- Several **read-layer defects** will become user-visible bugs as soon as
  management is added: community context is cached without the observer, the
  community name validator accepts names Hivemind will never index, the header
  uses the wrong avatar/cover source, `num_pending` is labelled as "weekly
  interactions", and navigating between community pages does not refetch the
  community record.
- The recommended shape is a **Community Studio**: a creation wizard, a
  role-aware management console, contextual moderation actions, and a
  community-aware composer/notifications/discovery layer.

**Contents:** 0 Executive summary · 1 Protocol reference · 2 Current Banksia
map · 3 Defects and gaps · 4 Opportunity catalogue · 5 Roadmap · 6 Community
creation deep dive · 7 Management console deep dive · 8 Cross-app integration ·
9 API/data notes · 10 Risks and non-goals · 11 Open questions · 12 Sources ·
Appendix A operation payloads · Appendix B proposed file map.

---

## 0. Executive summary

### 0.1 Maturity scorecard

| Area | Today | Verdict |
| --- | --- | --- |
| Discover communities | `/communities` directory, categories, relevance search, shelves, NSFW filter, partial `hive-123` lookup | Strong |
| Open a community | `/c/:name`, feed sorts, About/Rules/Team, subscriber list, insights | Good, with defects |
| Account memberships | `/@user/communities`, role filters, merged feed | Good, but subscriptions only |
| Publish into a community | Composer picker, subscription warning, rules link | Basic |
| Create a community | Nothing | **Missing** |
| Edit community settings | Nothing | **Missing** |
| Assign roles / manage team | Read-only team list | **Missing** |
| Moderate content (pin/mute/flag) | Read-only muted feed context | **Missing** |
| Member directory / muted-user list | Subscriber list only, capped at 100 | Partial |
| Community notifications | Generic inbox shows raw type names | Partial |
| Moderation queue | Nothing | **Missing** |
| Community branding (avatar/cover/theme) | Uses the community account's profile metadata | Wrong source |
| Community-aware publish checks | Warns when not subscribed | Incomplete |
| SEO/RSS/share for communities | Dynamic SPA page only | Basic |

### 0.2 What "complete" integration would look like

A user should be able to:

- discover a community and see at a glance whether they are a member, guest,
  moderator or admin;
- create a community in one guided flow, with the cost, permanence and key
  custody explained before anything is signed;
- post into a community from the community itself, with the right rules,
  restrictions and warnings in front of them;
- manage the community from a dedicated console: settings, avatar/cover, roles,
  members, muted users, pinned posts and a flag/moderation queue;
- moderate from the post they are already reading, with a note, without hunting
  for a separate admin page;
- receive community notifications that are labelled, grouped and actionable;
- see their communities in the dashboard, search, command palette and side
  navigation.

### 0.3 Recommended first slice

Do not start with the management console. Start with **Phase 0 correctness**
(S–M) and **Phase 1 create-community MVP** (L), because creation is the user's
explicit missing feature and it exercises the signing architecture we will need
for everything else. Then add the management console and moderation layer.

### 0.4 What is implemented in this worktree

The first pass focuses on safe foundations and the create-community flow:

- **P0 data correctness:** exact community-name validation, observer-aware
  `get_community` cache keys, observer-aware directory pages, community
  record clearing on auth change, community settings parsing, `num_pending`
  labels, and community avatar/cover resolution from `settings`.
- **Shared operation layer:** `communityOps.js` builders and validation for
  subscribe/unsubscribe, `updateProps`, `setRole`, `setUserTitle`,
  `mutePost`/`unmutePost`, `pinPost`/`unpinPost` and `flagPost`.
- **Creation logic:** `communityCreate.js` name generation, creation-form
  validation, bootstrap operation plan and success checklist.
- **Creation UI:** `/communities/create` with type/details/name/cost/keys,
  queued account creation and RC delegation, one-shot bootstrap signing with
  the new community posting key, and a success handoff.
- **Header and composer integration:** community header uses viewer context
  and community branding, shows the type, "New post" and "Manage"; the composer
  accepts `?community=`, carries type/role context into the picker, and warns
  about muted/restricted destinations.
- **Management console:** `/c/:name/manage` for owners/admins/mods with an
  overview, settings editor (properties, rules, NSFW, type, avatar/cover upload
  or URL, colours, default view), team role/title management, bulk role
  assignment, muted feed, pinned posts, recent flag notifications, direct
  mute/unmute/pin/unpin actions and an owner-key "appoint admin" handoff.
- **Reader reporting:** post menus can queue a `flagPost` report with a
  1–120 character note for the community team.
- **Notifications and queue:** community notification labels and a
  "Communities" filter, `min_score` support for team events, and queue
  summaries/refresh for community actions.
- **Discovery entry points:** create-community action in the directory,
  account empty state, command palette and route; Join from directory cards;
  My communities in the command palette; share for community pages.
- **Member list:** subscriber pagination in the community header.
- **Moderation analytics:** rolling 90-day notification activity by action,
  active moderators, flag notes, current muted authors/reasons and 7/30-day
  event counts. Explicitly bounded to the notification window and muted-feed
  sample.

Not implemented yet: a full historical moderation audit/log, community
RSS/sitemap metadata, onboarding interest picker and bulk member import from a
file. Those remain Phase 3+.

Verification for this worktree: `bun run lint` clean; `bun run test:fast`
332 files / 3,106 tests passing (49 skipped); `bun run build` succeeded;
`bun run perf:check` passed after small, measured budget adjustments for the
home and composer chunks. Nothing was deployed.

---

## 1. Protocol reference: what a Hive community actually is

This section is the source of truth for the design. It is based on the current
Hivemind implementation, not on older community design documents where the
operation names differed (`setRole` became `setRole` in the payload but role
values and constraints are enforced in SQL; the posts `community` metadata key
from the original design doc is not required — `parent_permlink` is what
Hivemind uses).

### 1.1 Identity and lifecycle

- A community is an **ordinary Hive account** whose name matches
  `^hive-[123]\d{4,6}$`.
  - `hive-` prefix.
  - one digit for type: `1` topic, `2` journal, `3` council.
  - four to six further digits.
  - Examples: `hive-10000`, `hive-174578`, `hive-3999999`.
- **There is no separate "create community" operation in Hivemind.** Hivemind
  auto-registers every newly created account that matches the name pattern.
  The "create" step is an ordinary `account_create` or `create_claimed_account`
  operation, signed by the creator's active key.
- The community name is the account name. It cannot be renamed. A community
  cannot be deleted. The account can be abandoned, but the name stays.
- The type digit is read at registration. `updateProps` can later change
  `type_id`, but the name keeps its original type digit. Treat type changes as
  an advanced action with a warning.
- The community account is the **owner**. Its keys control the owner role.
  Whoever holds the owner/posting keys can sign as the community, assign admins,
  and change settings. Losing those keys leaves the community manageable only
  by existing admins for admin-level actions, with no way to appoint another
  admin or recover the owner role.
- A new account has no Resource Credits. The community account must receive RC
  before it can publish its first community `custom_json` operation. This is a
  hard dependency for creation, not a nicety.

### 1.2 Types and roles

| Type | Digit | Who can post | Who can comment |
| --- | --- | --- | --- |
| Topic | 1 | Anyone not muted | Anyone not muted |
| Journal | 2 | Members and above | Anyone not muted |
| Council | 3 | Members and above | Members and above |

Hivemind roles (numeric values in parentheses):

| Role | Value | Capabilities |
| --- | ---: | --- |
| Muted | -2 | Posts/comments are auto-muted; cannot flag |
| Guest | 0 | Default role; can post/comment where the type allows |
| Member | 2 | Can post in journals and councils |
| Mod | 4 | Mute/unmute posts, pin/unpin, set roles below mod, set user titles |
| Admin | 6 | Everything a mod can do, plus edit settings and set roles below admin |
| Owner | 8 | The community account; can set admins; cannot be modified by `setRole` |

Rules enforced by Hivemind:

- At most **100** accounts can hold mod rank or above.
- An actor can only grant a role strictly below their own.
- An actor cannot modify an account at or above their own role.
- The owner role cannot be changed by `setRole`.
- A user has at most one role per community.
- Role changes are not retroactive. A newly muted user's old posts stay valid;
  new posts are muted.
- The default role is guest; "remove role" means set `guest`, not delete.

### 1.3 Community operations

All community state changes are `custom_json` operations with:

```json
{
  "required_auths": [],
  "required_posting_auths": ["<actor>"],
  "id": "community",
  "json": "[\"<action>\", { ... }]"
}
```

`<actor>` is the account signing. For normal team operations that is the
logged-in admin/mod. For bootstrap operations it is the community account
itself.

| Action | Body keys | Who may sign | Notes |
| --- | --- | --- | --- |
| `subscribe` | `community` | Any account | Duplicate subscribe is rejected by Hivemind SQL |
| `unsubscribe` | `community` | Any account | Duplicate unsubscribe is rejected |
| `updateProps` | `community`, `props` | Admin or owner | Replaces the provided properties; `settings` is replaced wholesale |
| `setRole` | `community`, `account`, `role` | Mod, admin or owner, below own role | `role` is `mod`, `member`, `guest`, `muted`, `admin` (owner cannot be assigned) |
| `setUserTitle` | `community`, `account`, `title` | Mod or above | Title is trimmed; max 32 chars in Hivemind code |
| `mutePost` | `community`, `account`, `permlink`, `notes` | Mod or above | Post must belong to the community; notes 1–120 |
| `unmutePost` | `community`, `account`, `permlink`, `notes` | Mod or above | Notes 1–120; parent must not be muted |
| `pinPost` | `community`, `account`, `permlink` | Mod or above | Post must belong to the community |
| `unpinPost` | `community`, `account`, `permlink` | Mod or above | Post must belong to the community |
| `flagPost` | `community`, `account`, `permlink`, `notes` | Any non-muted account | Notes 1–120; one flag per user per post |

`updateProps` allowed keys and current Hivemind limits:

| Property | Limit / rules |
| --- | --- |
| `title` | Required if present; 3–20 chars; cannot start with `@` or `#` |
| `about` | Up to 120 chars; may be blank |
| `lang` | Two-letter ISO 639-1 code |
| `is_nsfw` | Boolean |
| `description` | Up to 1,000 chars; may be blank |
| `flag_text` | Up to 1,000 chars; may be blank |
| `settings` | JSON object; `avatar_url` and `cover_url` must be `http(s)` and shorter than 1,024 chars |
| `type_id` | Integer 1, 2 or 3 |

Two important details:

1. **`settings` is replaced, not merged.** Any settings key the UI does not
   send will be lost. The settings editor must load the existing object, merge
   edits, and send the whole result.
2. **Unknown property keys are rejected.** Do not add app-specific keys to
   `updateProps`. Use a post or account metadata for app-only data.

### 1.4 Creation flow at the protocol level

There is no `create` action. The correct sequence is:

1. Choose type and a free name in `hive-[123]\d{4,6}`.
2. Create the account:
   - `claim_account` first if the creator has no account token, then
     `create_claimed_account`; or
   - `account_create` with the current account creation fee.
3. Delegate Resource Credits to the new community account. Without RC it cannot
   sign the first community operation.
4. Sign `updateProps` **as the community account** with its posting key:
   title, about, language, description, rules, NSFW, type, avatar/cover/settings.
5. Sign `setRole` **as the community account** to make the creator an admin.
6. Optionally subscribe the creator to the community (creator's posting key).
7. Optionally set co-admins/mod roles.

Steps 4 and 5 are the bootstrap problem. Every later admin action can be
signed by the creator's own account once they are an admin. The owner role is
only needed again to appoint/remove admins or perform other owner-level actions.

### 1.5 Read API used by communities

| Method | What it returns | Notes |
| --- | --- | --- |
| `bridge.list_communities` | Community summary records | Supports `sort: rank \| new \| subs`, `query`, `last`, `limit`, `observer` |
| `bridge.get_community` | Full record: title, about, lang, type, NSFW, subscribers, pending totals, description, flag_text, settings, `context`, `team` | `context` is only meaningful with `observer`; team is roles 4–8 |
| `bridge.list_all_subscriptions` | `[name, title, role, roleTitle]` rows for communities the account **subscribed to** | Does not find communities where the account has a role but is not subscribed |
| `bridge.list_community_roles` | `[name, role, title]` rows for non-guest roles, order by role then name | Max 1,000/page; good for members, muted users, team |
| `bridge.list_subscribers` | `[name, role, title, created_at]` rows | Max 100/page; subscriptions only |
| `bridge.get_ranked_posts` | Posts for a community tag, including `muted` sort | Limit capped at 20 |
| `bridge.account_notifications` | Notification rows | Default `min_score` 25; supports `last_id`, limit 100 |

`get_community` with `observer` is the right way to answer "what is my role and
am I subscribed?". It returns a `context` object with `role`, `subscribed` and
the user's community title. The current Banksia header instead fetches up to
100 subscribers and searches them, which is slower, incomplete and racy.

`list_communities` also accepts `observer` and returns the same `context` per
row, plus `admins`. Banksia's directory does not pass an observer, so it cannot
show "Joined"/role state.

### 1.6 Notifications

Community notifications use these types:

`new_community`, `set_role`, `set_props`, `set_title`, `mute_post`,
`unmute_post`, `pin_post`, `unpin_post`, `flag_post`, `subscribe`, `error`.

The bridge `url` field points to `c/<community>` or `@author/<permlink>`, which
is directly usable as an in-app link.

Hivemind assigns notification scores. A role/title notification for the target
account is score 35 when the target is subscribed to the community, and score
15 when they are not. The bridge's default `min_score` is 25. Therefore a role
change for a moderator/admin who is **not subscribed** can be invisible to the
normal notification request. A community management inbox should request a
lower `min_score` (or 0 and filter client-side) to see those events.

`illustration: get_community` returns `team` only for roles 4–8. It does not
include members or muted users. Use `list_community_roles` for those.

---

## 2. Current Banksia implementation map

### 2.1 User-facing surfaces

| Surface | Files | What exists |
| --- | --- | --- |
| Public directory `/communities` (`/c` alias) | `src/pages/communityIndex.vue`, `src/services/communityDirectory.js`, `src/services/chainData.js` | Search, categories, sorts, NSFW filter, shelves, paging, SEO metadata |
| Community page `/c/:name` | `src/pages/browse.vue`, `src/components/communityHeader.vue`, `src/components/community/CommunityInsights.vue`, `CommunityFeed.vue` | Header, subscribe/unsubscribe, About/Rules/Team, subscribers, "activities", feed sorts, insights and moderation context |
| Account communities `/@user/communities` | `src/pages/communities.vue` | Subscription cards, role filters, search, sort, merged feed |
| Composer | `src/pages/compose.vue`, `src/services/communityPicker.js`, `src/services/publish.js` | Community/tags picker, subscribed/recent/known options, rules link, outside-subscription warning |
| Dashboard | `WidgetCommunityPulse.vue`, `WidgetCommunityGrowth.vue`, `WidgetCommunitySpotlight.vue`, `myCommunitiesFeed.js`, `communityPulse.js`, `communityGrowth.js`, `communitySpotlight.js` | Single-community pulse, my-communities pulse, local growth baseline, daily spotlight, my-communities feed widget |
| Search | `src/services/unifiedSearch.js`, `searchReads.js`, `src/pages/search.vue` | Community results and filters in unified search |
| Post cards/pages | `postPreview.vue`, `postFooter.vue`, `HomePostRow.vue`, `PostPeek.vue`, `src/pages/post.vue` | Community title/avatar links, community fact panel |
| Navigation | `MainLayout.vue`, `CommandPalette.vue`, `router/routes.js` | Communities entry in explore drawer, footer, palette |
| Moderation display | `communityModeration.js`, `moderationContent.js`, `CommunityInsights.vue` | Muted-reason labels and community context explanation |

### 2.2 Services and data layer

- `src/services/community.js`
  - `communityInsights`: aggregate recent posts into cadence, authors, payouts,
    top-ten share, NSFW/restricted signals, muted sample.
  - `buildCommunityCards`: merge subscription rows with community records.
  - `mergeCommunityFeeds`: round-robin merged feed with pinned posts.
  - `fetchCommunityInsightData`: pages the created feed and muted feed.
- `src/services/communityDirectory.js`
  - Card normalisation, categories, local sorts, relevance scoring, summary.
  - `isHiveCommunityName` and `communityTypeLabel/Key`.
- `src/services/communityPicker.js`
  - Normalise subscription rows, build composer options, filter, subscription
    warning.
- `src/services/communityPulse.js`, `communityGrowth.js`,
  `communitySpotlight.js`, `myCommunitiesFeed.js`
  - Pure summaries plus bounded reads for dashboard widgets.
- `src/services/chainData.js`
  - `fetchCommunity`, `fetchAccountSubscriptions`, `fetchCommunityInfoBatch`,
    `fetchCommunityDirectoryPage`, `fetchCommunityNameMatches`,
    `invalidateCommunityCache`.
- `src/services/api.js`
  - `bridgeRequest`, `apiListCommunities`, `apiListAllSubscriptions`.
- `src/stores/hive/actions.js`, `mutations.js`, `state.js`
  - `getCommunityInfo`, `getCommunitySubscriptions`, `communityInfo` map,
    `user.communities` session list.

### 2.3 Write path today

The only community write is subscribe/unsubscribe in
`src/components/communityHeader.vue`:

```js
const json = JSON.stringify([action, { community: communityAccount }])
this.$hiveStore.addToQueue([
  this.loggedInUser,
  'posting',
  ['custom_json', {
    required_posting_auths: [this.loggedInUser],
    id: 'community',
    json
  }]
])
```

That is roughly 10 lines of the entire write surface. There is:

- no `communityOps` service with validated builders;
- no post-broadcast hook for community state;
- no role-aware UI;
- no moderator actions;
- no creation flow.

`src/services/queue.js` already knows how to label a community custom_json
(`communitySummary`) but only understands `subscribe`/`unsubscribe`; everything
else becomes "Update @community". `src/services/queueAuthority.js` treats a
`custom_json` with `required_auths` as active and otherwise posting, which is
correct for community ops, but the queue also requires the signer to equal the
logged-in account. That is the main architectural constraint for owner-level
operations.

### 2.4 Existing tests and docs

Existing community coverage:

- `tests/unit/community.spec.js` — insights.
- `community-directory.spec.js` — role sorting, feed merge, directory cards.
- `community-browser*.spec.js`, `community-fetch.spec.js`,
  `community-name-search.spec.js`, `community-index-clear.spec.js`.
- `community-picker.spec.js`, `community-moderation.spec.js`,
  `communityPulse.spec.js`, `communityGrowth.spec.js`,
  `communitySpotlight.spec.js`.
- E2E community, moderation, dashboard and composer cases.

Relevant workstreams:

- W29 profile communities directory and merged feed.
- W61 composer community picker.
- W62 public community browser.
- W64 community search and discovery.
- W69 my communities feed.
- W78 community moderation context.

The existing docs explicitly call out follow-ups that this proposal picks up:
`list_community_roles` for a muted/team list, no historical moderation audit,
and long-tail community visibility limits.

---

## 3. Defects and gaps

### 3.1 Correctness defects to fix before adding management

These are not speculative; they follow directly from the current code.

| ID | Defect | Evidence | Impact | Fix |
| --- | --- | --- | --- | --- |
| D1 | Community cache ignores the observer | `chainData.js` uses `loadCached('community:' + name, ...)` while `fetchCommunity(name, observer)` varies by observer | First fetch wins. A guest's `{}` context can be served to a signed-in user for 60s, or vice versa. Role/subscribed state is wrong | Include observer in the cache key, or store context separately; clear community cache on login/logout |
| D2 | Community name validator accepts impossible names | `communityDirectory.js:55` uses `/^hive-[1-9][0-9]{0,6}$/`; Hivemind is `/^hive-[123]\d{4,6}$/` | Search and exact-name lookup spend requests on names that can never exist; "create" validation would be inconsistent | One shared `isCommunityName` helper with Hivemind's exact regex |
| D3 | Header does not refetch community info when the route community changes | `communityHeader.vue` only calls `getCommunityInfo` in `mounted` when undefined; the `account` watcher only refreshes subscribers | Navigating from one community to another can show the previous/empty title and metadata | Watch `account.name` and fetch `getCommunityInfo(name, { force })`; abort stale requests |
| D4 | Subscribe state is inferred from the first 100 subscribers | `communityHeader.vue` `userSubscribed` scans `subscribers` from `bridge.list_subscribers` with no paging | Moderators of large communities can be shown "Subscribe" even when subscribed; button flashes "Subscribe" while loading | Use `get_community` `context.subscribed`/`context.role` with the observer; load subscriber list only when the tab opens |
| D5 | `num_pending` is labelled "Weekly interactions" | `communityHeader.vue:18`; `community.js:126` | Hivemind defines `num_pending` as the number of posts with pending payouts, not weekly interactions. Misleads every community page | Label it "Posts awaiting payout" (or remove it); use sampled 7-day counts for interactions |
| D6 | Community avatar/cover come from the wrong source | `communityHeader.vue` avatar uses `hiveAvatarUrl(account.name)`; cover comes from the account's `posting_json_metadata`; `CommunityCard`, `feedReference.feedAvatar` also use `hiveAvatarUrl` | Hivemind stores community branding in `settings.avatar_url`/`settings.cover_url`; custom community art is ignored | Add a community asset resolver: settings first, then account avatar, with safe URL handling |
| D7 | `communityInfo` store is global per name, not per observer | `stores/hive/state.js` `communityInfo: {}`; mutation keyed by name | Logging in/out or switching account can leave another user's role context | Store context keyed by observer or clear on auth change; store the public record separately from viewer context |
| D8 | Community picker treats every tag as a community | `communityPicker.js:11` `COMMUNITY_RE = /^[a-z][a-z0-9.-]{2,15}$/` and `communityAvatarUrl` returns `hiveAvatarUrl(tag)` | Free-form tags/categories look like communities and fetch unrelated `@tag` avatars | Distinguish `hive-[123]\d{4,6}` communities from arbitrary tags; only use community metadata/avatars for real communities |
| D9 | Notifications label community events poorly and can miss them | `notifications.js` known labels stop at vote/reply/mention/follow/reblog/transfer; `bridge.account_notifications` uses default `min_score` 25 | `set_role`, `set_title`, `mute_post`, `flag_post` etc. show as raw type strings or are filtered out when score is 15 | Add all community types, group them, and lower `min_score` for the community/mod inbox |
| D10 | "Activities" is a public community-account notification feed, not a moderation log | `communityHeader.vue` calls `bridge.account_notifications({ account: this.account.name })` | Users may read it as moderation history; it actually contains subscription/new-community events for the community account | Rename it "Community activity" and add a separate team log/mod queue for the signed-in user |
| D11 | Directory does not pass observer | `fetchCommunityDirectoryPage` has no observer parameter; `communityIndex.vue` never passes one | Logged-in users cannot see Joined/role badges in the directory | Add observer to the wrapper and cards; use `context` from `list_communities` |
| D12 | Account communities page says "owns, moderates or follows" but reads subscriptions only | `communities.vue` uses `fetchAccountSubscriptions`; `list_all_subscriptions` only joins `hive_subscriptions` | A moderator/admin who never subscribed is invisible; the page overclaims | Change copy or add a managed-communities source; see §9.1 |
| D13 | `communityInfo` lacks the community type/restriction in the header | `communityHeader.vue` shows title/about/stats but not Topic/Journal/Council | Users cannot tell why they cannot post, or why a feed is read-only | Expose `type_id`/`typeLabel` and show a type badge and membership requirement |
| D14 | No pre-publish check for journal/council membership or muted role | `communityPicker.js` only warns when outside subscriptions | Hivemind will auto-mute a guest's post in a journal/council, or any muted user's post. The app lets them publish silently | Add a publish block/warning using `context.role` and community type |
| D15 | `communityModeration` treats `settings.restricted` as a real Hivemind setting | `communityModeration.js` checks `settings.restricted`/`settings.posting_restricted`; `communityInsights` does the same | The current Hivemind `updateProps` schema has no `restricted` setting; restriction is type-based | Derive restricted from `type_id` (journal/council); do not claim a setting exists |

### 3.2 Missing capabilities

#### A. Community creation and lifecycle

- No create-community entry point anywhere.
- No name generator, availability check or type explanation.
- No account-creation integration for `hive-` accounts.
- No RC delegation plan for the new community account.
- No key generation/export/import flow for the community account.
- No bootstrap sequence (`updateProps` + `setRole` + subscribe).
- No post-create checklist or "open community"/"write first post" handoff.
- No way to adopt or repair an existing `hive-` account that has no settings.

#### B. Settings and branding

- No settings editor.
- No avatar/cover upload or URL fields.
- No language/NSFW/type editing.
- No rules (`flag_text`) editor.
- No community theme (`settings.bg_color`, `bg_color2`, `default_view`) support.
- No preview of the community page while editing.

#### C. Roles, team and membership

- No role assignment UI.
- No `list_community_roles` usage; team list is read-only `get_community.team`.
- No member/muted list, search or pagination.
- No user-title editor (`setUserTitle`).
- No "you are muted here" explanation or recovery path.
- No way to find communities you manage but do not subscribe to.
- No "request membership" affordance for journals/councils (Hivemind has no
  native request op; the UX must be honest about that).

#### D. Moderation

- No pin/unpin action.
- No mute/unmute post action.
- No flag/report post action.
- No moderation note dialog, counters or validation.
- No flag queue, no per-community mod inbox.
- No role-aware post menus.
- No optimistic updates or cache invalidation for moderation actions.
- No audit/log surface beyond the current muted-feed sample.

#### E. Publishing

- No "New post" CTA on the community page.
- No `?community=` prefill for `/compose`.
- No community rules acknowledgement.
- No type/role/NSFW warnings before publish.
- No automatic `nsfw` tag when posting to an NSFW community.
- No community-specific default tags/beneficiary presets (as local UX, not
  chain-enforced).
- No "also reblog to my blog" discoverability for community posts (the
  underlying support exists).

#### F. Discovery and personalization

- No Joined/role badges in the directory.
- No "my communities" quick switcher in the nav or palette.
- No onboarding interest picker that subscribes in bulk.
- No recommendations ("because you post in X", "similar to Y").
- No language filter.
- No "new in your communities" shelf with unread/seen state.
- No community-specific search within a feed.
- No related communities on a community page.

#### G. Notifications and inbox

- No community notification group/filter.
- No role-change, flag, mute, pin or settings-event labels.
- No mod queue built from `flag_post`.
- No "community error" surface (Hivemind sends `error` notifications when a
  community op is rejected).
- No badge for community-specific unread events.

#### H. SEO, sharing and distribution

- No community RSS.
- No community sitemap/prerender set beyond `/communities`.
- No share card per community.
- No invite link/copy action.
- No "share community" in post/community menus.

### 3.3 Severity summary

- **Fix now (P0):** D1–D6, D9, D14. These directly break state, labels or safety.
- **Fix with management work (P1):** D7, D8, D10–D13, D15.
- **Build after creation (P2–P4):** management console, moderation, discovery.

---

## 4. Opportunity catalogue

Each item has an effort hint: S (days), M (1–2 weeks), L (2–4 weeks).
Impact is relative to community users, not the whole app.

### 4.1 Community creation and ownership

| ID | Opportunity | Impact | Effort |
| --- | --- | --- | --- |
| C1 | Guided create-community wizard from the directory | Very high | L |
| C2 | Name generator and live availability checker (`hive-<type><5 digits>`) | High | S |
| C3 | Cost breakdown: account token vs HIVE fee, RC delegation, permanence | High | S |
| C4 | Key ceremony: generate, show once, download recovery file, confirm saved | Very high | M |
| C5 | One-shot bootstrap signing for `updateProps`/`setRole` with the new community posting key | Very high | M |
| C6 | Post-create checklist: open community, write first post, invite moderators | High | S |
| C7 | "Adopt an existing community account" for users who created one elsewhere | Medium | M |
| C8 | Owner-only action panel for appointing admins (requires community key) | Medium | M |
| C9 | Community recovery kit guidance (owner key offline, SmartLock import) | High | S |

### 4.2 Settings and identity

| ID | Opportunity | Impact | Effort |
| --- | --- | --- | --- |
| S1 | Settings editor: title/about/lang/description/rules/NSFW/type | Very high | M |
| S2 | Avatar/cover upload with safe URL validation | High | M |
| S3 | Community theme from `settings.bg_color`/`bg_color2`/`default_view` | High | M |
| S4 | Live preview / unsaved-change guard | Medium | S |
| S5 | Settings diff and confirmation before signing | High | S |
| S6 | Preserve unknown settings keys on save | High | S |

### 4.3 Roles and membership

| ID | Opportunity | Impact | Effort |
| --- | --- | --- | --- |
| R1 | Team/member/muted list from `list_community_roles` with paging | High | M |
| R2 | Role assignment dialog (admin/mod/member/guest/muted) | Very high | M |
| R3 | Per-user title editor | Medium | S |
| R4 | Member search and joined date | Medium | S |
| R5 | "Muted in this community" explanation and moderator contact | High | S |
| R6 | Managed-communities list for team members who are not subscribed | Medium | M |
| R7 | Membership request helper for journals/councils (mention/copy, not a fake op) | Medium | S |

### 4.4 Moderation

| ID | Opportunity | Impact | Effort |
| --- | --- | --- | --- |
| M1 | Role-aware post menu: pin/unpin, mute/unmute, flag | Very high | M |
| M2 | Note dialog with 1–120 char validation | High | S |
| M3 | Flag/report action for every reader | High | S |
| M4 | Community mod queue from `flag_post` notifications | High | M |
| M5 | Recent community activity/error feed from notifications | Medium | M |
| M6 | Optimistic action state + cache invalidation | High | S |
| M7 | Muted-user list and un-mute flow | High | S |
| M8 | Moderation audit caveat: no historical log, only 90-day notifications | High | S |

### 4.5 Publishing

| ID | Opportunity | Impact | Effort |
| --- | --- | --- | --- |
| P1 | "New post" CTA on community page with `?community=` prefill | Very high | S |
| P2 | Pre-publish type/role/muted checks | Very high | M |
| P3 | Rules acknowledgement for first post in a community | Medium | S |
| P4 | Auto-add `nsfw` tag for NSFW communities | Medium | S |
| P5 | Community preset tags/beneficiaries stored locally | Medium | M |
| P6 | "Also reblog to my blog" surfaced for community posts | Medium | S |
| P7 | Create community from the composer picker ("Can't find it? Create it") | High | S |

### 4.6 Discovery and engagement

| ID | Opportunity | Impact | Effort |
| --- | --- | --- | --- |
| O1 | Joined/role badges in directory, shelves and spotlight | Very high | S |
| O2 | My-communities quick switcher in nav/palette | High | S |
| O3 | Onboarding interest picker that bulk-subscribes | High | M |
| O4 | "New in your communities" shelf with seen state | High | M |
| O5 | Language filter and language-aware sorting | Medium | S |
| O6 | Related communities (shared authors/tags) | Medium | L |
| O7 | In-community search / filter loaded feed | Medium | M |
| O8 | Community page "top posts this week" and pinned carousel | Medium | M |
| O9 | Invite/share link and copy handle | Medium | S |

### 4.7 Notifications and distribution

| ID | Opportunity | Impact | Effort |
| --- | --- | --- | --- |
| N1 | Full community notification type labels | High | S |
| N2 | Communities filter + moderation filter | High | S |
| N3 | Community group in inbox with role/flag deep links | High | M |
| N4 | `min_score` handling for team events | High | S |
| N5 | Community RSS and sitemap inclusion | Medium | M |
| N6 | Community share cards / OG metadata | Medium | M |

### 4.8 Highest-leverage combination

If only one larger investment is possible:

**Phase 0 correctness + C1–C6 + M1/M3 + P1/P2 + N1/N2 + O1.**

That yields a coherent story: discover a community, join it, post into it with
the right checks, create your own, moderate it, and receive the events.

---

## 5. Recommended roadmap

### Phase 0 — Correctness and shared primitives (S–M)

Goal: stop lying to users and make the data model safe for write features.

Deliverables:

1. One shared `isCommunityName` helper using `^hive-[123]\d{4,6}$`.
2. `fetchCommunity` cache key includes observer; `communityInfo` stores public
   record and viewer context separately; clear on auth change.
3. `communityHeader` fetches community info on route change; uses
   `context.subscribed`/`context.role`; lazy-loads subscribers/activity tabs.
4. Community asset resolver (`settings.avatar_url`/`cover_url` first).
5. Correct labels for `num_pending`, `num_authors`, `sum_pending`.
6. Notification labels for every community type and `min_score` handling.
7. `fetchCommunityDirectoryPage` accepts and forwards `observer`.
8. `communityPicker` distinguishes actual communities from arbitrary tags.
9. Add `communityOps.js` with pure, validated operation builders for
   subscribe/unsubscribe/updateProps/setRole/setUserTitle/mute/unmute/pin/unpin/
   flag. No UI yet.
10. Unit tests for names, cache keys, operation payloads and limits.

Exit criteria: all existing community tests pass; new unit tests cover every
operation payload and validation limit; header state is correct for guest,
subscriber, mod and admin on the same community.

### Phase 1 — Create-community MVP (L)

Goal: close the explicit missing feature without building the whole console.

Deliverables:

1. `CommunityCreateDialog` / `/communities/create` route.
2. Type cards, name generator/availability, details form, validation.
3. Cost summary and permanence warning.
4. Key generation, download and confirmation.
5. Queue account creation + RC delegation.
6. Poll for account/indexer readiness.
7. One-shot bootstrap signing of `updateProps` + `setRole` with the new
   community posting key.
8. Subscribe creator (queued) and refresh local state.
9. Success screen with "Open community", "Write first post", "Invite".
10. Recovery/retry path if the bootstrap fails.

Exit criteria: a testnet or mocked end-to-end run creates a community, sets
title/about/type/rules, makes the creator admin, subscribes them, and lands on
the community page with correct data. A live run on mainnet is optional and
must be explicitly approved because it burns HIVE and is irreversible.

### Phase 2 — Community management console (L)

Goal: let owners/admins/mods run a community without leaving Banksia.

Deliverables:

1. `/c/:name/manage` shell with permission gate.
2. Overview tab: health, pending payouts, recent activity, quick actions.
3. Settings tab: title/about/lang/description/rules/NSFW/type/avatar/cover/theme.
4. Team tab: roles, titles, add/change, member/muted lists.
5. Moderation tab: flagged posts, muted posts, recent community errors.
6. Pinned posts tab.
7. Owner-only "appoint admin" flow with explicit key handoff.
8. Optimistic updates, cache invalidation and post-broadcast refresh.
9. Notification deep links into the relevant tab.

Exit criteria: an admin can change settings and roles and pin/mute a post; a mod
can flag, mute and pin; a non-team user gets a clear permission explanation.

### Phase 3 — Contextual moderation and publishing (M)

Goal: make community participation part of the normal reading/writing flow.

Deliverables:

1. Post menu actions for team members: pin, mute, flag.
2. Flag/report action for all readers, with note.
3. "New post" CTA and `?community=` prefill.
4. Pre-publish type/role/muted/NSFW checks.
5. Community rules acknowledgement.
6. Notification community filter and mod inbox.
7. Dashboard "My communities" + "Moderation queue" widgets.

### Phase 4 — Discovery, identity and distribution (M)

Goal: make communities a first-class part of the product, not a page.

Deliverables:

1. Joined/role badges in directory, shelves and spotlight.
2. My-communities nav/palette entries.
3. Onboarding interest picker.
4. Community theme/branding polish.
5. Community RSS/sitemap/share cards.
6. Related communities and in-community search.
7. Managed-communities discovery for team members.

### Phase 5 — Advanced ownership and analytics (M–L)

Goal: serve power users without compromising the local-first model.

Deliverables:

1. Community key vault / owner-only signing flow (explicit, one operation at a
   time).
2. Adopt/repair existing community account flow.
3. Community growth history via local snapshots or a small public archive.
4. Community moderation audit from notifications (bounded and honest).
5. Standards work: document the community operation builders and share with
   other Hive frontends if useful.

---

## 6. Community creation deep dive

This is the feature the user explicitly called out. It deserves more detail
than the rest because it crosses account creation, keys, RC, signing authority
and irreversible chain state.

### 6.1 Product flow

Entry points:

- **Discover communities** header: primary "Create community" button.
- **My communities** empty state: "Start a community" secondary action.
- **Composer community picker**: "Can't find it? Create a community" footer.
- **Command palette**: "Create a community".
- **Profile community page**: a small "Create" action for signed-in users.

Flow:

| Step | Screen | Content | Primary action |
| --- | --- | --- | --- |
| 0 | Intro | What a community is, permanence, ownership, fee | Start |
| 1 | Type | Topic / Journal / Council cards with posting/commenting rules | Continue |
| 2 | Identity | Title (3–20), about (≤120), language, description (≤1,000), rules (≤1,000), NSFW | Continue |
| 3 | Branding | Optional avatar URL/upload, cover URL/upload, theme colours/default view | Continue |
| 4 | Name & cost | Generated `hive-<type><5 digits>`, availability check, account token vs HIVE fee, RC delegation | Check name / Continue |
| 5 | Keys | Generate keys, show once, download, confirm saved, optional SmartLock/Keychain import | Create |
| 6 | Progress | Queued → account created → RC delegated → settings applied → admin assigned → subscribed | Retry if needed |
| 7 | Success | Community card, "Open community", "Write first post", "Invite a moderator" | Finish |

The user must be able to go back without losing form state. The key ceremony
must be a blocking step: no account creation until the recovery kit is
downloaded or the user explicitly confirms they have saved it.

### 6.2 Validation matrix

Enforce exactly what Hivemind enforces, plus product-level requirements.

| Field | Rule | Where enforced |
| --- | --- | --- |
| Community name | `^hive-[123]\d{4,6}$`; account must not exist; no leading/trailing spaces | Client + chain account create |
| Type | 1, 2 or 3; default Topic | Client; type_id in `updateProps` |
| Title | 3–20 chars; trimmed; cannot start with `@` or `#` | Client; Hivemind re-validates |
| About | ≤120 chars; trimmed; may be blank | Client; Hivemind |
| Language | Two-letter ISO 639-1 | Client; Hivemind |
| Description | ≤1,000 chars; trimmed; may be blank | Client; Hivemind |
| Rules/flag_text | ≤1,000 chars; trimmed; may be blank | Client; Hivemind |
| NSFW | Boolean | Client; Hivemind |
| Avatar/cover | `http(s)`, <1,024 chars; image type checked by upload pipeline | Client; Hivemind |
| Settings | Known object; preserve unknown keys; do not add app-specific keys | Client; Hivemind |
| Account token / fee | Token available or liquid HIVE ≥ current creation fee | Client |
| RC delegation | Default 5B RC, minimum enough for bootstrap | Client |
| Keys saved | Explicit confirmation | Client only |
| Signed-in | Required | Client |

### 6.3 Operation sequence

Recommended sequence (separate queue items where authority differs):

```text
1. [posting] claim_account                      (only if no account token)
2. [active]  create_claimed_account             (token path)
   or [active] account_create                   (fee path)
3. [posting] rc delegate_rc                     (after account exists)
4. [posting] community updateProps              (signed by community account)
5. [posting] community setRole(creator, admin)  (signed by community account)
6. [posting] community subscribe(creator)       (signed by creator)
```

Why split:

- 1–3 are the creator's authority and go through the normal action queue.
- 4–5 need the **community account's** posting key. The queue intentionally
  refuses to sign as another account (`queueAuthority.js`), so these are a
  one-shot direct signing step using the freshly generated posting key.
- 6 is the creator's authority and can go back through the queue.

Optional:

- 7. `setRole` for co-admins/mods, signed by the creator admin after step 5.
- 8. A welcome post draft, created locally and never published automatically.

### 6.4 Signing architecture

There are three options. The recommendation is B with a later path to C.

| Option | Mechanism | Pros | Cons |
| --- | --- | --- | --- |
| A. Queue only | Try to queue `updateProps` as `[communityName, 'posting', ...]` | Reuses one UI | `queueAuthorityError` rejects signing as another account; Keychain/SmartLock would need community keys and the queue's owner check would need a redesign |
| B. Queue for creator, direct one-shot for community bootstrap | Creator ops via `addToQueue`; `updateProps`/`setRole` via `broadcastOperations(ops, postingWif)` using the generated key in memory | Minimal change, no key storage, clear boundary, works with all login methods because the creator's account is only used for account creation/RC | One direct signing path outside the queue; must handle errors, retries and key lifetime carefully |
| C. Community key vault | Import community account into SmartLock/Keychain and add a "sign as community" mode | Good for recurring owner actions | Larger scope, more security UX, still optional |

Recommended B details:

- Generate the account keys in the browser (reuse the existing
  `generateKeys`/`createPassword` helpers from `src/services/hiveTx.js`).
- Keep the keys only in component memory; never in Pinia, localStorage,
  sessionStorage, logs, telemetry or error reports.
- After the account exists and RC is delegated, call
  `broadcastOperations([updatePropsOp, setRoleOp], keys.posting)`.
- Clear the private keys from memory immediately after the broadcast attempt.
  Keep the public keys and the recovery file until the user leaves the success
  screen.
- If the transaction fails, offer "retry with the same keys" while the user is
  still on the progress screen. If they leave, recovery requires the downloaded
  key file.
- Do not auto-retry a direct signed transaction blindly. `updateProps` is
  idempotent, but a lost response can mean the op already landed. Re-read
  `get_community` and compare settings before retrying.

### 6.5 Failure modes and recovery

| Failure | Detection | UX |
| --- | --- | --- |
| Account name taken between check and create | `account_create` error / `get_accounts` non-empty | Return to name step; suggest a new suffix |
| No account token and insufficient HIVE | Pre-check balance | Explain both paths; link to `/create` or wallet |
| Account creation queued but not indexed yet | Poll `get_accounts`/`get_community` with timeout | Progress state "Waiting for Hive to index the account" |
| RC delegation not landed | Bootstrap transaction fails with RC error | Keep keys in memory; "Retry after RC arrives"; show delegation status |
| `updateProps` rejected | Hivemind `error` notification and/or transaction failure | Show the bridge message; most likely a validation mismatch |
| `setRole` rejected | Notification/transaction failure | Community exists but creator is not admin; retry with the same owner key |
| User closes tab before bootstrap | No account recovery if keys were not saved | Warn before creation; include a "resume setup" note in the recovery kit |
| Lost response after broadcast | Uncertain state | Re-read community; if props/role match, treat as success |
| Community name is valid but Hivemind does not index it | Account exists, `get_community` 404 | Wait; Hivemind may lag or the name pattern may be wrong (should not happen after validation) |

### 6.6 Security and trust

- **Whoever holds the community owner key controls the community.** Say this
  plainly, not in small print.
- Do not email keys, put them in a URL, or store them in the browser. The
  recovery file is the user's responsibility.
- Offer SmartLock import for posting/active keys after creation, but recommend
  keeping the owner key offline. The existing `/create` page already has this
  pattern.
- Warn that the creation fee is burned and the name cannot be changed or
  deleted.
- Show the full `hive-` name, not just the title, at confirmation. Titles can
  impersonate other communities; the account name is the real identity.
- Do not invent a "delete community" action. There is none.
- Do not claim ownership can be transferred. It cannot; transferring the keys
  is the only practical handoff.
- If a user creates a community from a shared device, prompt them to sign out
  and remove the recovery file after transfer.
- Rate-limit the name availability check and the key generation, and never
  expose whether a name was "recently checked" to other users.

### 6.7 Creation tests

Unit:

- Name regex accepts `hive-10000`, `hive-174578`, `hive-3999999`; rejects
  `hive-40000`, `hive-1`, `hive-123`, `hive-abcdef`, longer than 16 chars.
- Title/about/description/rules/language/settings validation boundaries.
- `updateProps` payload contains only known keys and preserves merged settings.
- `setRole` payload uses `admin` for the creator.
- RC delegation operation shape and default.
- Bootstrap transaction contains exactly the expected two operations.
- No key material in any serialisable state or telemetry payload.

E2E (mocked account creation and Hivemind):

- Full happy path; lands on `/c/hive-...` with the new title/type/rules.
- Name collision returns to the name step.
- Insufficient HIVE shows both funding paths.
- Bootstrap failure leaves a retry path and does not claim success.
- Guest cannot open the create route.

Manual/live (optional, mainnet approval required):

- Create one real community with the minimum viable settings, verify it appears
  in `get_community`, `list_communities`, the directory, the account page and
  another Hive frontend.
- Record the account name, transaction IDs, fee and RC delegation.
- Do not use a valuable account for the first live test.

### 6.8 Creation acceptance criteria

- A signed-in user with an account token or enough HIVE can create a community
  without leaving Banksia.
- The community has a title, about, language, type, rules and NSFW state before
  the wizard reports success.
- The creator is an admin and subscribed.
- The user has been forced to save a recovery file, and the UI never stores the
  private keys.
- The new community is immediately visible in the directory, the account
  communities page and the composer.
- Failures are diagnosable and retryable; no partial success is reported as
  success.

---

## 7. Management console deep dive

### 7.1 Route and layout

Proposed routes:

| Route | Purpose |
| --- | --- |
| `/c/:name/manage` | Overview and quick actions |
| `/c/:name/manage/settings` | Community properties and branding |
| `/c/:name/manage/team` | Roles, titles, members, muted users |
| `/c/:name/manage/moderation` | Flags, muted posts, recent errors |
| `/c/:name/manage/pins` | Pinned posts |
| `/c/:name/manage/owner` | Owner-only actions (appoint admin, key guidance) |

Alternative: a modal/drawer opened from the community page, with tabs. A route
is better for deep links from notifications ("A user flagged a post") and for
permission gating.

Permission gate:

- Guest/member: no console entry, or a read-only "About the team" link.
- Mod: overview, moderation, pins, team read-only.
- Admin: all except owner-only actions.
- Owner: all.

Use `get_community` with observer for the role. Do not infer from a subscriber
list.

### 7.2 Settings editor

Fields and behavior:

- Load `get_community` record.
- Merge current `settings` object; only overwrite fields the user changed.
- Show character counters.
- Validate before enabling save.
- Show a diff/confirmation sheet: "Title: X → Y; Rules: changed; NSFW: on".
- Sign one `updateProps` with the admin/owner's posting key.
- On success, invalidate `community:*`, `communities:*`, the store record and
  any snapshots; re-fetch.
- On failure, keep the form and show the bridge/transaction error.
- Warn when changing `type_id`: posting/commenting permissions change
  immediately for new content; old content is not re-evaluated.
- Warn that `settings` is replaced wholesale if the UI cannot load it.

### 7.3 Team and membership

- Use `list_community_roles({ community, last, limit })` for team, members and
  muted users.
- Use `list_subscribers` for joined date and subscriber-specific list.
- Role dialog:
  - show current role and allowed target roles based on the actor's role;
  - prevent granting equal/higher roles in the UI (Hivemind also rejects);
  - require confirmation; no note field in `setRole`;
  - explain the effect of `muted` (new posts auto-muted, cannot flag) and
    `guest` (lifts a mute);
  - for journals/councils, explain that `member` is required to post.
- User title dialog:
  - `setUserTitle`, max 32; show the title next to the user in the community.
- Member search: client-side over loaded pages; show "load more" until the
  page is short.
- Muted users: role `muted`; offer "Restore to guest".
- Owner-only:
  - appoint/remove admins requires the owner role and therefore the community
    account's posting key;
  - provide an explicit "Sign as community" action with a warning; do not
    silently switch identity.

### 7.4 Moderation tab

Sources:

- **Flags**: `bridge.account_notifications` for the signed-in user, filtered to
  `flag_post`, with `min_score` low enough to include team events. Each row
  links to the post and shows the note payload.
- **Muted posts**: `get_ranked_posts({ sort: 'muted', tag: community })`; show
  reasons and links. This is a current sample, not a full history.
- **Recent community errors**: notification type `error`; useful when an
  operation was rejected by Hivemind.
- **Recent actions**: notification types `set_role`, `set_props`, `set_title`,
  `mute_post`, `unmute_post`, `pin_post`, `unpin_post`, `flag_post` for the
  team.

Actions:

- mute/unmute with a note (1–120);
- pin/unpin;
- open post;
- copy note/link;
- no bulk mute without explicit selection and confirmation.

Honesty:

- Hivemind does not expose a complete historical moderation log or per-post
  moderator notes beyond the notification payload. Do not pretend the list is
  complete. Say "last 90 days of notifications" when that is the source.
- Flag notifications are the only reliable queue source. If the user was not a
  team member when the flag occurred, it may not be in their inbox.

### 7.5 Post-level actions

Add a role-aware menu to `postFooter.vue` / `postPreview.vue` / post page:

- Reader: Flag/report (if the post belongs to a community and the viewer is not
  muted).
- Mod+: Pin/unpin, mute/unmute with note.
- Admin+: "Open community settings" shortcut.

The menu needs the viewer's role in the post's community. Fetch `get_community`
with observer on demand, or pass it from the community page. Do not fetch for
every card; cache by community and observer.

### 7.6 State and cache behavior

After a community op:

1. Invalidate `community:<name>` (all observers), `communities:*`, and
   `subscriptions:*` as appropriate.
2. Refresh `get_community` with the current observer.
3. Refresh the community card/shelf if mounted.
4. Refresh the signed-in account's `user.communities` when the op changes
   subscription or role.
5. Refresh notifications/badge counts for flag/mod actions.
6. Do not re-fetch the entire directory for a single role change; patch the
   visible card and let the cached page expire.

The queue already calls `invalidateOperationCaches` after a broadcast
(`components/queue.vue`). Extend `refreshAfterAction` for `custom_json` id
`community` to call the community store refresh path.

---

## 8. Cross-app integration

### 8.1 Composer

- Accept `?community=<name>` and prefill the draft destination.
- Add "Create a community" as a footer action in the picker.
- Show community type, NSFW state, your role and subscription state in the
  option row/card.
- Pre-publish checks:
  - journal/council + guest → block with "Only members can post here";
  - muted role → block with "You are muted in this community";
  - NSFW → add `nsfw` tag and show a consent note;
  - outside subscription → keep the advisory warning, but do not block.
- Add a "rules acknowledged" local state per community/account, not on chain.
- Add local presets only (default tags/beneficiaries) and label them as local.
- Surface the existing "also reblog to my blog" option for community posts.

### 8.2 Community page

- Visible `h1`/title and type badge, not just a screen-reader heading.
- Use community branding (avatar/cover/theme) from `settings`.
- Add a "New post" CTA and "Share"/"Invite" actions.
- Show pinned posts as a real section, not only in the feed merge.
- Add "Your role" badge and a "Manage" action for team members.
- Add a "Members" tab backed by `list_subscribers` plus `list_community_roles`.
- Rename "Activities" to "Community activity" and add a team-only
  "Moderation activity" tab or console link.
- Add empty/NSFW/restricted states that explain the type.

### 8.3 Post page and cards

- Community chip already links to the community; add a small "role" hint when
  the viewer is team.
- Add flag/report to the post menu.
- For mods, add pin/mute actions.
- Show community rules link and "muted here" context when the post is muted.
- Add "More from this community" section.

### 8.4 Notifications

- Add labels/icons for every community type.
- Add filters: "Communities" and "Moderation".
- Group by community; show the community title/avatar.
- For `flag_post`, add a "Review" action to the console.
- For `set_role`, show the new role; for `error`, show the payload.
- Request `min_score: 0` for a dedicated community inbox or mod queue, and
  filter client-side. Keep the general inbox at the default to avoid noise.
- Add a community badge count in the header only when there is an actionable
  moderation event (flag/role change), not every subscription.

### 8.5 Dashboard and home

- "My communities" widget already exists; add Joined/role and a Manage action.
- Add a "Moderation queue" widget for team members, fed by flag notifications.
- Add "New in your communities" with per-community seen state.
- Add a "Community health" card for managed communities: subscribers, pending
  payouts, active authors, last post, open flags.
- Keep the existing growth/spotlight widgets; fix their labels if they inherit
  the `num_pending` mistake.

### 8.6 Discovery, profiles and search

- Directory: show Joined/role badges, language filter, "Managed by you" shelf.
- Account profile: show community roles more prominently; add "Communities you
  manage" if not subscribed.
- Search: add a "Communities" filter chip and a "search in this community"
  scope on community pages.
- Command palette: "My communities", "Create community", "Manage community",
  and direct jumps to subscribed communities.
- Onboarding: after account creation, offer an interest picker that
  bulk-subscribes to 3–10 communities and seeds the home feed.

### 8.7 SEO, RSS and sharing

- Community pages already set dynamic page metadata; add a prerender or
  edge-meta path for the top communities so crawlers see title/about.
- Add a community RSS feed and include community pages in the sitemap.
- Add a share card with community branding and stats.
- Add an invite link and copy action.
- Add JSON-LD `CollectionPage`/`DiscussionForumPosting` where appropriate.

### 8.8 Navigation

- Add "My communities" and "Moderating" groups to the explore drawer for
  signed-in users.
- Add a community switcher in the header or command palette.
- Add keyboard shortcuts for "go to my communities" and "create community" if
  the existing keyboard system supports it.

---

## 9. API and data notes

### 9.1 "Communities I manage but do not subscribe to"

`bridge.list_all_subscriptions` joins `hive_subscriptions`, not `hive_roles`.
So the account communities page cannot find a moderator/admin who never
subscribed. There is no reverse "roles by account" endpoint.

Options:

1. **Honest copy:** call the page "Communities you follow" and add a separate
   "Manage a community" search by name.
2. **Local managed list:** when a user opens a community where they have a
   role, or receives a `set_role` notification, remember that community name in
   local storage for the account. Merge it into the account page with a
   "Managed" badge and a "Subscribe" action.
3. **Account history scan:** page `condenser_api.get_account_history` for
   `community` custom_json authored by the account and extract community names.
   This is expensive and incomplete for roles granted by someone else (the
   actor is the granter, not the target), so it is a fallback, not the primary
   source.
4. **Notification scan:** `set_role` notifications identify communities where
   the account has a role, but only for the last 90 days and only if the
   notification score is visible. Use it as a hint.

Recommendation: options 1 + 2 now, option 3 later if needed.

### 9.2 Community records and viewer context

- Keep a public record cache keyed by community name.
- Keep a separate viewer context cache keyed by `name + observer` (or store
  context on the record with an observer key and clear on account change).
- `get_community` with observer is cheap enough for the community page; use it
  instead of `list_subscribers` for the subscribe button.
- `list_communities` with observer gives Joined/role for directory rows; pass
  the observer from `communityIndex.vue`.

### 9.3 Pagination

- `list_community_roles`: max 1,000 per page, ordered by role desc/name; use
  `last` as the last account name for the same role.
- `list_subscribers`: max 100 per page; use `last` as the last account name.
- `list_communities`: max 100; existing directory paging is fine.
- `account_notifications`: max 100; use `last_id` for older pages.

### 9.4 Settings shapes

`settings` is a JSON object from Hivemind, but it may be empty or contain keys
this app does not know. Build a `communitySettings` helper that:

- parses a stringified value defensively (some nodes/clients may return a
  string);
- merges known keys;
- preserves unknown keys;
- validates `avatar_url`/`cover_url`;
- provides safe defaults for `default_view`, colours and layout;
- never writes app-only keys.

### 9.5 Cache invalidation

Add a single `refreshCommunityState(name, observer)` action that:

- invalidates `community:<name>`, `communities:*` and `subscriptions:*` as
  needed;
- re-fetches the public record with the observer;
- updates the store;
- emits an event or bumps a version so mounted cards can update.

Call it from:

- queue `refreshAfterAction` for `community` custom_json;
- settings save;
- role change;
- subscribe/unsubscribe;
- moderation actions that affect the muted feed or pins.

---

## 10. Risks, constraints and non-goals

### Risks

- **Irreversible creation.** A wrong name or lost key cannot be undone. The
  wizard must be slower and clearer than a normal form.
- **Key custody.** The community owner key is more dangerous than a normal
  password because it controls a public identity. Do not normalise storing it.
- **Signing boundary.** The queue intentionally refuses to sign as another
  account. Bypassing that for community bootstrap must be a narrow, explicit,
  audited path.
- **Hivemind lag.** A newly created account may not appear in `get_community`
  immediately. Use polling with a timeout, not a fixed sleep.
- **Node support.** `list_community_roles` may not be enabled on every public
  node (W78 noted this). Feature-detect and fall back to `get_community.team`
  and `list_subscribers`.
- **Notification completeness.** Notifications are 90-day and score-filtered.
  Do not present them as a full audit log.
- **Moderation false confidence.** The muted feed is a sample; the bridge does
  not expose every moderator note. Keep the existing honest language.
- **Impersonation.** Titles are not unique and can mimic other communities.
  Show the `hive-` name at decision points and consider a "new community" badge.
- **Spam.** Creation costs HIVE, which is a natural rate limit, but the UI
  should still prevent accidental double submission.

### Non-goals (for now)

- A custodial community account or server-held keys.
- Deleting or renaming communities (not possible).
- A complete historical moderation audit (no reliable source).
- A native "join request" custom_json (not part of Hivemind; do not invent one).
- Automatic moderation or punishment from heuristics.
- A global community leaderboard based on incomplete data.
- Cross-posting one post into multiple communities (Hive has one category;
  reblog is the existing workaround).

---

## 11. Open product questions

1. Should community creation be a full page or a dialog? A page is easier for
   deep links, back/forward and the key ceremony; a dialog is faster from the
   directory.
2. Should we require a recovery-file download, or allow "I saved it" only? The
   former is safer; the latter is faster.
3. Should the creator be auto-subscribed and auto-admin? Yes, but confirm
   whether they can opt out of the subscription.
4. Should we support "adopt an existing community account" in the first
   release, or only brand-new accounts?
5. Should owner-only admin appointment be in the first release, or deferred
   until the key-vault design is settled?
6. How much community branding should we allow in settings (avatar/cover only,
   or colours/theme/default view)?
7. Should the management console be a route under `/c/:name/manage`, or a
   separate `/manage/c/:name` surface? The former is more discoverable.
8. Should community notifications get their own inbox filter, or be grouped
   under "Other" with labels?
9. Do we want a public "community activity" feed on the community page, given
   that it exposes subscription events already public on chain?
10. Which failure mode is worse: a community that exists but is unconfigured
    (if bootstrap fails), or blocking creation until every step succeeds? The
    chain forces the former; design the recovery path accordingly.

---

## 12. Sources

Primary Hivemind implementation (current `master` of
`openhive-network/hivemind`):

- `hive/indexer/community.py` — role enum, type constants, op schema,
  validation limits, `updateProps` props.
- `hive/db/sql_scripts/community.sql` — SQL permission checks, role limits,
  mute/pin/flag constraints, `update_community_props`.
- `hive/db/sql_scripts/hive_post_operations.sql` — `process_community_post`,
  parent permlink/type behavior.
- `hive/db/sql_scripts/postgrest/bridge_api/bridge_api_get_community.sql` —
  record, `context`, `team`.
- `bridge_api_list_communities.sql` — observer context and sorts.
- `bridge_api_list_all_subscriptions.sql` — subscriptions only.
- `bridge_api_list_community_roles.sql` — roles and paging.
- `bridge_api_list_subscribers.sql` — subscribers and limits.
- `bridge_api_account_notifications.sql` — notification shape and score
  filtering.
- `hive/db/sql_scripts/postgrest/utilities/notifications.sql` — notification
  type names and messages.
- `hive/db/sql_scripts/update_communities_rank.sql` — `num_pending`,
  `sum_pending`, `num_authors` definitions.

Product references:

- Ecency "Create a community" and "Moderate a community" guides — useful
  comparison for the creation flow and management surfaces.
- Pixagram community wiki — explicit creation sequence (account, RC, admin,
  settings) and current limits.
- Hivemind `docs/communities.md` — original design and role/type intent.

Banksia references:

- `src/services/community.js`, `communityDirectory.js`, `communityPicker.js`,
  `communityModeration.js`, `communityPulse.js`, `communityGrowth.js`,
  `communitySpotlight.js`, `myCommunitiesFeed.js`.
- `src/services/chainData.js`, `src/services/api.js`, `src/services/queue.js`,
  `src/services/queueAuthority.js`, `src/services/cacheInvalidation.js`.
- `src/pages/communityIndex.vue`, `src/pages/communities.vue`,
  `src/pages/browse.vue`, `src/pages/compose.vue`, `src/pages/create.vue`,
  `src/pages/claimAccount.vue`.
- `src/components/communityHeader.vue`, `src/components/community/*`,
  `src/components/dashboard/WidgetCommunity*.vue`,
  `src/components/queue.vue`, `src/components/notifications.vue`.
- `docs/workstreams/W29`, `W61`, `W62`, `W64`, `W69`, `W78`.

---

## Appendix A — Operation payload examples

### Subscribe

```json
["subscribe", { "community": "hive-174578" }]
```

### Update community properties

```json
["updateProps", {
  "community": "hive-174578",
  "props": {
    "title": "Example Community",
    "about": "A short description",
    "lang": "en",
    "description": "Longer Markdown description",
    "flag_text": "Be kind.",
    "is_nsfw": false,
    "type_id": 1,
    "settings": {
      "avatar_url": "https://example.com/avatar.png",
      "cover_url": "https://example.com/cover.jpg",
      "default_view": "list"
    }
  }
}]
```

### Set role

```json
["setRole", {
  "community": "hive-174578",
  "account": "alice",
  "role": "mod"
}]
```

### Set user title

```json
["setUserTitle", {
  "community": "hive-174578",
  "account": "alice",
  "title": "Lead curator"
}]
```

### Mute a post

```json
["mutePost", {
  "community": "hive-174578",
  "account": "alice",
  "permlink": "example-post",
  "notes": "Off-topic for this community"
}]
```

### Pin a post

```json
["pinPost", {
  "community": "hive-174578",
  "account": "alice",
  "permlink": "example-post"
}]
```

### Flag a post

```json
["flagPost", {
  "community": "hive-174578",
  "account": "alice",
  "permlink": "example-post",
  "notes": "Spam or scam"
}]
```

All of these are wrapped in:

```json
["custom_json", {
  "required_auths": [],
  "required_posting_auths": ["<signer>"],
  "id": "community",
  "json": "<the JSON string above>"
}]
```

---

## Appendix B — Proposed file map

New pure services:

- `src/services/communityOps.js` — operation builders, role/name/settings
  validation, note/title limits.
- `src/services/communitySettings.js` — parse/merge/validate settings, safe
  assets, theme helpers.
- `src/services/communityCreate.js` — name generation, availability helpers,
  bootstrap operation planning, recovery-kit metadata.
- `src/services/communityNotifications.js` — community type labels, filters,
  grouping, actionable mod queue shaping.

New UI:

- `src/pages/createCommunity.vue` or `src/components/community/CreateCommunityDialog.vue`.
- `src/pages/communityManage.vue` plus tab components:
  - `CommunityManageOverview.vue`
  - `CommunityManageSettings.vue`
  - `CommunityManageTeam.vue`
  - `CommunityManageModeration.vue`
  - `CommunityManagePins.vue`
  - `CommunityManageOwner.vue`
- Shared `CommunityRoleBadge.vue`, `CommunityTypeBadge.vue`,
  `CommunityAsset.vue`, `CommunityNoteDialog.vue`.

Changes to existing files:

- `src/services/chainData.js` — observer cache, observer-aware directory,
  `list_community_roles`/`list_subscribers` wrappers.
- `src/services/communityDirectory.js` — shared name regex, context-aware cards.
- `src/services/community.js` / `communityModeration.js` — correct labels and
  type-derived restriction.
- `src/services/notifications.js` — community labels, filters, `min_score`.
- `src/services/communityPicker.js` — real community vs tag, type/role/NSFW.
- `src/stores/hive/actions.js` / `mutations.js` / `state.js` — separate public
  record and viewer context; refresh actions.
- `src/components/communityHeader.vue` — context-based subscribe, community
  assets, type badge, lazy tabs, route refresh, manage/new post actions.
- `src/components/community/CommunityFeed.vue` — optional pinned section,
  settings-driven style.
- `src/components/queue.vue` — community `refreshAfterAction`.
- `src/pages/compose.vue` — query prefill, create link, publish checks.
- `src/pages/post.vue` / `postFooter.vue` — flag/pin/mute actions.
- `src/layouts/MainLayout.vue`, `CommandPalette.vue` — my communities,
  create/manage entries.
- `src/router/routes.js` — create/manage routes.

Tests:

- `tests/unit/community-ops.spec.js`
- `tests/unit/community-settings.spec.js`
- `tests/unit/community-create.spec.js`
- `tests/unit/community-notifications.spec.js`
- extend `community-directory.spec.js`, `community-fetch.spec.js`,
  `community-picker.spec.js`, `community-moderation.spec.js`.
- E2E: `e2e/community-create.spec.js`, `e2e/community-manage.spec.js`,
  extend `e2e/community.spec.js`, `e2e/composer.spec.js`,
  `e2e/moderation.spec.js`, `e2e/dashboard.spec.js`.

---

## Final recommendation in one paragraph

Treat communities as a first-class object with a read model, a write model and
a permission model. Fix the observer/cache/name/asset/label defects first, then
ship a careful creation wizard that uses the existing account-creation and
delegation plumbing plus a narrow one-shot bootstrap signer, then build the
management console and contextual moderation on top of the same validated
operation builders. The result is not just "create community" — it is a
community client that can discover, join, publish, moderate, brand and operate
a community without leaving Banksia, while staying local-first and honest about
what Hivemind exposes.
