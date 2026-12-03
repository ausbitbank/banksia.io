# Gamification brainstorm — making Banksia sticky without making it a slot machine

**Date:** 2026-12-03
**Status:** brainstorm / pre-planning
**Scope:** product ideas for habit, discovery, identity and play across the SPA.
**Non-goal:** a parallel points economy, paid boosts, or anything that rewards spending.

---

## TL;DR

Banksia already contains the best gamification material on the internet: a live
economy with real scoreboards. HP, reputation, rewards, witness rank, proposal
outcomes, follower counts, badges, skins and a year of history are all *real*
progress. The job is not to invent points on top of that. The job is to make the
real progress legible, collectable and worth coming back to.

Five signature bets, in order:

1. **Field Word** — a daily five-letter puzzle drawn from the Hive glossary,
   playable offline, shareable as an emoji grid. Cheap, sticky, on-brand.
2. **Chain Passport** — milestone stamps derived from public chain history
   (first post, first vote, 100 HP, first witness vote, HPUD, and so on) with a
   shareable passport card.
3. **Field Trails** — short guided quests that teach the app by doing: Explorer,
   Creator, Curator, Governor, Trader, Steward. This is activation and feature
   discovery disguised as progress.
4. **Daily Briefing** — a calm dashboard ritual: today's chain weather, one
   historical note, one thing to try, one thing that needs you.
5. **HPUD + Seasons** — monthly Hive Power Up Day recognition and time-boxed
   themed quest bundles, including the December Wrapped season.

Everything can be local-first. No backend, no public global leaderboard, no
notification pressure, no rewards that touch money. That is a feature, not a
limitation: progress stays private, portable and honest.

---

## 1. What "gamification" should mean here

Gamification is game design applied to non-game activity: goals, feedback,
progress, collection, challenge, narrative, status, surprise. It is not "add
points and badges until the numbers go up."

The audience matters. The analytics review estimates roughly 400–900 real visits
per day, dominated by Hive power users checking witnesses, proposals, accounts,
wallets and their own publishing workflow. These are not people who need to be
tricked into opening the app. They are people with a dense, high-stakes tool and
a dozen other Hive front ends competing for the same five minutes.

So the retention problem is not "make the button more addictive." It is:

- **Activation:** a new or occasional user cannot see the shape of the app.
- **Discovery:** most users only ever touch three surfaces.
- **Ritual:** there is no reason to open Banksia on a quiet day.
- **Identity:** the app does not yet reflect "who I am on Hive" strongly enough.
- **Delight:** the chain is fascinating, but the UI rarely lets you *play* with it.

Self-Determination Theory gives a useful lens. People persist when three needs
are met:

| Need | What it means here | Banksia mechanic |
| --- | --- | --- |
| **Competence** | "I understand this chain and this tool." | Trails, field notes, passport, quizzes |
| **Autonomy** | "I choose what to care about." | Optional quests, local-only progress, no forced paths |
| **Relatedness** | "I belong to this community." | Community challenges, curator recaps, HPUD, sharing |

A fourth, very Hive-specific need sits on top: **stewardship**. Governance is a
real responsibility here. Gamifying witness and proposal participation is not
frivolous; it is civic design.

---

## 2. Constraints that shape the design

These come from the repo and should be treated as hard rules, not suggestions.

- **Local-first.** Dashboard layouts, drafts, appearance, search and moderation
  already live in the browser. New progress state should too. No account on a
  Banksia server, no sync backend, no PII.
- **Keys and money are sacred.** Never reward a transfer, a market order, a
  power-up or a vote with a game token. Never make a signing action feel like a
  game move. Financial actions stay reviewed, queued and boring.
- **No site-controlled ranking.** The product explicitly rejects a site-wide
  feed ranking or global ban list. A site-wide public leaderboard would violate
  the same principle. Prefer private progress or opt-in crew codes.
- **Calm aesthetic.** "The Midnight Field Guide": flat cards, hairlines, one
  accent per meaning, no glow for decoration. Confetti, coin showers and cartoon
  mascots would read as a different product.
- **Accessible by default.** Reduced motion, keyboard access, visible focus,
  text alternatives, no color-only feedback.
- **Sparse network effects.** Any social feature must work for a user with zero
  friends on Banksia. Sharing is a bonus, not a dependency.
- **Honest data.** Never show a fake streak, a fake rank or an invented reward.
  If a chain read fails, say so.

---

## 3. The loop stack

Think in five nested loops. A feature should belong to one, and ideally feed the
next.

| Loop | User question | Mechanic | Examples |
| --- | --- | --- | --- |
| **Session** (0–5 min) | "What can I do that's fun right now?" | Play / discover | Field Word, Higher/Lower, a mystery block, the Cabinet |
| **Daily** | "What changed since yesterday?" | Ritual / briefing | Daily Briefing, notifications triage, chain weather |
| **Weekly** | "How am I doing?" | Recap / reflection | Curator recap, witness report card, writing rhythm |
| **Monthly / seasonal** | "What is happening in the community?" | Event / shared goal | HPUD, Wrapped season, Advent calendar, a themed season |
| **Long-term** | "Who am I on Hive?" | Identity / collection | Chain Passport, skins, badges, growth rings |

The current app is strongest at the **session** loop (explore a block, check a
market) and the **long-term** loop (Wrapped, Vibe, skins). It is weakest at the
**daily** and **weekly** loops. That is the gap worth filling first.

One strategic note: because the audience is power users rather than a daily
mass-market consumer base, **weekly rituals may matter more than daily
streaks**. A Monday governance check or a Friday recap is a healthier habit than
a "don't break the chain" daily obligation. Build both, but weight the weekly
one more heavily.

---

## 4. Signature concepts

### 4.1 Field Word — the daily puzzle

**One line:** A five-letter word puzzle drawn from the Hive glossary and the
Banksia field-guide vocabulary. Six guesses. One word a day. Shareable.

**Why it works**

- It gives a reason to open the app that is not a notification and not a task.
- It is deterministic and offline-friendly, so it cannot be broken by a node
  failure.
- It teaches vocabulary (BLOCK, VOTES, POWER, VESTS, STAKE, TOKEN, CHAIN,
  NODES, BLOOM, TRAIL, GUIDE, SPORE, ROOTS, GROVE, FLORA, PETAL).
- The emoji grid is a proven, low-effort social object.
- It is cheap: one page, one word list, one local stats panel.

**Mechanics**

- Daily word chosen from a curated list by UTC date, not by chain data. A tiny
  hash of `YYYY-MM-DD` indexes the list, so the same day gives the same word
  everywhere and offline.
- Six guesses, green / yellow / grey, with letter-mark symbols as well as color
  so it is not color-only.
- After solving (or failing), reveal a one-paragraph "field note" about the word
  and a link to the relevant surface (e.g. VESTS → `/witnesses` or
  `/@user/wallet`).
- Local stats: played, win %, current streak, max streak, guess distribution.
  Streak uses grace days and never scolds.
- Share text: `Banksia Field Word 2026-12-03  4/6` plus the grid, and a link to
  `/word`.
- Archive: last 30 days, local only, for people who miss a day.

**Placement:** `/word` route; a compact card on the Daily Briefing widget; a
drawer entry under a new "Play" or "Field Guide" section. Not on the critical
path of any financial page.

**Effort:** S (1–2 days plus a word list and tests).
**Risk:** derivative of Wordle; avoid the name and the visual clone. Keep the
copy in Banksia's voice. Do not make it the homepage.

---

### 4.2 Chain Passport — real milestones, not fake points

**One line:** A private, shareable passport of things you have actually done on
Hive, derived from public chain data.

**Why it works**

- It is a collection with meaning. Every stamp is evidence of a real action.
- It gives new users a natural "what next?" list that is not a generic checklist.
- It gives long-time users a reason to look back and a beautiful thing to share.
- It replaces "XP" with something more Hive-native: a record of participation.

**Stamp catalogue (v1)**

| Stamp | Source | Kind |
| --- | --- | --- |
| Joined Hive | `account.created` | chain |
| First post | `comment` op with no parent / bridge posts | chain |
| First reply | `comment` op with parent | chain |
| First vote cast | `vote` op in filtered history | chain |
| First author reward | `author_reward` | chain |
| First curation reward | `curation_reward` | chain |
| 100 HP / 1,000 HP / 10,000 HP | vesting shares + delegations | chain |
| First delegation out | `delegate_vesting_shares` | chain |
| First witness vote | `account.witness_votes` | chain |
| First DHF vote | proposal vote history | chain |
| 1 year / 5 years on Hive | `account.created` | chain |
| 100 followers | `get_follow_count` | chain |
| Profile complete | posting metadata | chain |
| Published a skin | account theme metadata | chain |
| Hive Power Up Day | `transfer_to_vesting` on the 1st | chain |
| Completed a Field Trail | local progress | local |
| Played 7 Field Words | local progress | local |
| Composed in Banksia | local publish event | local |

**Design details**

- Each stamp: icon, title, short description, earned date, evidence link
  (block, tx, account, proposal), and a `chain` or `local` label. Never imply a
  local stamp is chain-verified.
- Locked stamps show what would earn them and link to the relevant surface. This
  turns the passport into the best onboarding checklist in the app.
- Group stamps into chapters: **Arrival**, **Voice**, **Stake**, **Stewardship**,
  **Craft**, **Play**.
- A shareable "Passport 2026" card, reusing the existing canvas card pattern
  (`wrappedCard.js`, `vibeCard.js`) and `ShareCardActions.vue`.
- Export/import JSON, because local-only progress should be portable.

**Placement:** `/@user/passport` page; a profile tab next to Wrapped and Vibe; a
dashboard widget; a link from Account Welcome.

**Effort:** M (the derivation is similar to `wrapped.js`; the UI is the work).
**Risk:** history pagination is expensive for very active accounts. Use filtered
history and bounded pages, cache for an hour, and fail soft. Treat "not found"
as "not seen yet", not "not earned".

---

### 4.3 Field Trails — learn the instrument by using it

**One line:** Short, optional quests that guide a user through a real workflow,
one meaningful action at a time.

**Why it works**

- Banksia is dense. A trail is a tour guide that does not hide features.
- Progress is a natural reward for exploration; no points required.
- Completion can unlock cosmetics (a stamp, a badge frame, a seasonal card
  template) without gating any feature.

**Trail examples**

| Trail | Steps (5–6) | Payoff |
| --- | --- | --- |
| **Explorer** | Open latest block · open a transaction · search an account · view a proposal · check node health | Explorer stamp + `wallet`/`network` dashboard preset suggestion |
| **Creator** | Write a draft · add a tag/community · add a beneficiary · preview markdown · queue or publish · open your post | Creator stamp + composer snippet pack |
| **Curator** | Upvote a post · open your vote history · review a downvote · set a moderation preset · save a search | Curator stamp + curator recap card |
| **Governor** | Review the witness list · vote for a witness · read a DHF proposal · check your vote expiry · review proposal funding | Governor stamp + governance preset |
| **Trader** | Open the internal market · check the HBD peg · set a price alert · export a CSV · review open orders | Trader stamp + market preset |
| **Steward** | Audit authorities · enable SmartLock · review recovery options · read the security notes · check phishing lists | Steward stamp + safety preset |

**Mechanics**

- Definitions are declarative data, not hard-coded UI:
  `{ id, title, steps: [{ id, label, route, done(state) }] }`.
- A small progress store records `visitedRoutes`, action events (`vote`,
  `follow`, `comment`, `publish`, `queue`, `delegate`, `witnessVote`,
  `proposalVote`, `themePublish`, `skinPublish`, `moderationChange`) and
  timestamps.
- Completion is checked lazily on the trail page and on route changes. No
  background work.
- A trail map page (`/field-guide` or `/trails`) shows the six trails as a
  stylised map, with "you are here" and a next step.
- Command palette gets "Continue your trail".
- Guest users can complete read-only trails; write steps prompt sign-in without
  blocking the trail.

**Placement:** `/trails` page; a small "Continue trail" card on Home for new
users; Account Welcome links to it; a dashboard widget.

**Effort:** M. The definitions are easy; the event plumbing and testing are the
work.
**Risk:** definitions drift when routes change. Keep them in one data file and
test every route. Do not nag; the card is dismissible and the trail is always
optional.

---

### 4.4 Daily Briefing — a calm reason to open the app

**One line:** A single widget or page that answers "what changed, what is
interesting, and what needs me?" in under a minute.

**Why it works**

- It creates a daily ritual without push notifications.
- It compresses the checks power users already do into one card.
- It gives the app a voice and a point of view, which is rare in Hive tooling.

**Contents**

1. **Chain weather.** A small, honest state: calm / choppy / stormy, derived from
   HBD peg distance, witness missed blocks and node latency. With a one-line
   explanation and links to `/hbd`, `/witnesses`, `/nodes`.
2. **On this day.** A curated historical note keyed by month-day: Hive launch,
   notable hard forks, first block, community milestones. Static data, no
   backend.
3. **One thing to try.** Deterministic rotation through underused surfaces,
   seeded by date + account. E.g. "Open a proposal's voter overlap" or "Compare
   two communities' active authors." Always a link, always optional.
4. **One thing that needs you.** Claimable rewards, pending queue items, unread
   notifications, a proposal closing soon, HPUD today. This is the practical
   layer; it links to the owning page rather than duplicating it.
5. **Field Word.** A one-line entry point to the daily puzzle.
6. **Your rhythm.** "4 visits this week" or "3 posts this month", not "don't
   break the chain". Grace days, no loss framing.

**Placement:** a `briefing` dashboard widget (add to the 33-widget registry in
`src/services/dashboardLayout.js`); a compact version for guests on Home; a
`/today` route for direct linking.

**Effort:** S–M. Most data already exists; the curation and copy are the work.
**Risk:** another card competing for dashboard space. Make it optional, keep it
short, and make every line link somewhere useful. Do not duplicate the
notifications, wallet or governance widgets; summarise and link.

---

### 4.5 HPUD + Seasons — a community calendar

**One line:** Recognise the traditions Hive already has, and give the app a
seasonal rhythm.

**Hive Power Up Day (HPUD)**

- On the 1st of each month, show a small, non-pushy banner: "It's Hive Power Up
  Day. Power up 10 HIVE to join in." Link to the wallet power-up flow.
- Detect participation from `transfer_to_vesting` history on the 1st (UTC).
- Award a passport stamp and a shareable HPUD card. Track a months-in-a-row
  rhythm, with grace.
- No monetary reward, no prize draw, no leaderboard. Recognition only.

**Seasons**

- A season is a 4–6 week themed bundle of 3–5 quests and a cosmetic payoff.
- Examples: **Season of Stewardship** (authority audit, witness vote, recovery
  review), **Season of Curation** (vote, comment, recap), **Wrapped Season**
  (December: build and share your Wrapped), **Season of Firsts** (for new
  accounts).
- A season page with a progress ring, a short narrative and links. Definitions
  live in `src/data/seasons/` as JSON so they can rotate without code changes.
- Completion unlocks a seasonal Vibe card template or a stamp.

**Why it works:** Hive already has HPUD, Wrapped and community tag events. The
app should be the place where those traditions are legible, not invent new ones
from scratch.

**Effort:** M (content authoring is the main cost).
**Risk:** seasonal content can feel like a marketing calendar. Keep it sparse:
one active season at a time, always optional, always tied to a real Hive
practice.

---

### 4.6 The Cabinet — collectible chain specimens

**One line:** A cabinet of notable chain objects, collected by visiting them.

**Concept**

A curated set of 12–20 "specimens": the genesis block, Hive's launch block, the
first `@hiveio` post, a landmark DHF proposal, a famous account, a record
transfer, a hard-fork block, a community founding post. Each has an illustrated
card and a two-sentence field note. Viewing the object on Banksia collects the
card locally.

**Why it works:** It turns exploration into collection, teaches chain history,
and produces beautiful shareable cards. It fits the naturalist metaphor better
than almost any other idea.

**Effort:** M. The code is small; the curation and illustration are the work.
**Risk:** obscure references. Start with 12 unmistakable ones and let the
community suggest more.

---

### 4.7 Higher/Lower — a fast chain game

**One line:** Two cards, one question: which is higher?

**Concept**

Rapid-fire rounds using live public data:

- Which block had more transactions?
- Which account has more HP?
- Which post earned more?
- Which proposal has more votes?
- Which community has more active authors?

Ten rounds, a streak, a shareable score. All reads are cached and preloaded in
batches so the game feels instant and does not hammer nodes.

**Why it works:** It is genuinely fun, it teaches chain literacy, and it uses
data the app already has. It is also a natural fit for a "Play" drawer entry.

**Effort:** S–M.
**Risk:** data latency and missing values. Preload a pool, show a loading state,
and skip rather than guess. Do not use it to imply investment advice.

---

### 4.8 Growth rings — a visual identity for an account

**One line:** A generative "tree rings" visual built from account age, HP,
posts and rewards.

**Concept**

Concentric rings: one per year on Hive, thickness by HP, notches for posts,
colour by activity. Used on the passport, the Vibe card and Wrapped. It is a
data visualisation that doubles as a personal mark.

**Why it works:** It is distinctive, on-brand and shareable without being
childish. It gives long-time accounts a status object that is earned, not
purchased.

**Effort:** S–M (pure SVG/canvas, deterministic).
**Risk:** gimmick if overused. Keep it as a supporting visual, not the main event.

---

## 5. Full idea catalogue

A wider list, grouped by job. "Effort" is rough: S ≈ 0.5–2 days, M ≈ 2–5 days,
L ≈ 1–2 weeks including tests and states.

### A. Discover and learn

| Idea | What it does | Data | Effort | Notes |
| --- | --- | --- | --- | --- |
| **Field Trails** | Guided quests across six personas | routes + local events | M | Best activation bet |
| **Field Notes** | Collectible 2–3 sentence help entries per surface | static | S | Doubles as onboarding/help |
| **Chain Passport** | Milestone stamps and a shareable card | chain history | M | Best identity bet |
| **The Cabinet** | Collect notable chain objects | curated refs | M | Best "delight" bet |
| **Trail map** | A visual map of the app with progress | local | S | Makes the app legible |
| **Glossary quiz** | 3-question quiz after a field note | static | S | Reinforces learning |
| **Weekly chain detective** | A clue-based mystery pointing at a block/tx | curated | M | High engagement, high authoring cost |

### B. Daily and weekly ritual

| Idea | What it does | Data | Effort | Notes |
| --- | --- | --- | --- | --- |
| **Field Word** | Daily five-letter puzzle | static word list | S | Start here |
| **Daily Briefing** | Weather + note + suggestion + needs-you | mixed | S–M | Start here |
| **On this day** | Historical chain note | static | S | Feeds the briefing |
| **Chain weather** | Calm/choppy/stormy network state | HBD, witnesses, nodes | S | Small personality win |
| **Inbox triage** | "All caught up" state for notifications | existing | S | Satisfying, low risk |
| **Queue all-clear** | A clear, calm end state for pending actions | existing | S | Do not gamify signing itself |
| **Weekly recap** | Mini-Wrapped: posts, votes, rewards, top find | chain | M | Fills the annual gap |

### C. Create and curate

| Idea | What it does | Data | Effort | Notes |
| --- | --- | --- | --- | --- |
| **Writing rhythm** | Monthly goal ("3 posts"), not a daily streak | local + posts | S | Avoid volume incentives |
| **Draft shelf** | Show draft age and "ready to publish" nudges | local | S | Reduces abandoned drafts |
| **Curator recap card** | Your week in votes, authors and rewards | chain | M | Shareable identity |
| **Early bird** | "You voted in the first hour" stat | chain timestamps | S | Fun, low risk |
| **Conversation streak** | Reply to 3 people this week | chain + local | S | Encourages real dialogue |
| **Snippet/template unlocks** | Cosmetic composer packs for trail completion | local | S | Useful, not gating |

### D. Govern and steward

| Idea | What it does | Data | Effort | Notes |
| --- | --- | --- | --- | --- |
| **HPUD tracker** | Recognise the monthly power-up tradition | history | S | Strong community fit |
| **Witness report card** | Weekly health of the witnesses you vote for | existing | S | Reinforces stewardship |
| **Governance coverage** | "You voted on 3 of 5 proposals this round" | chain | M | Frame as coverage, not a score |
| **Authority audit trail** | A calm checklist of key-safety reviews | local | S | Safety, not fear |
| **Delegation garden** | Visualise who you delegate to and why | chain | M | Beautiful, low risk |

### E. Collect and express

| Idea | What it does | Data | Effort | Notes |
| --- | --- | --- | --- | --- |
| **Skin collection** | Track adopted skins, sets and remix lineage | local + themes | M | Extends the theme wall |
| **Badge frames** | Cosmetic frames for the profile shelf | local unlocks | S | Purely visual |
| **Seasonal Vibe templates** | Unlock card styles by participating | local | S | Shareable |
| **Growth rings** | A generative account mark | chain | S–M | Identity object |
| **Passport export** | JSON export/import of local progress | local | S | Portability and trust |

### F. Social and community

| Idea | What it does | Data | Effort | Notes |
| --- | --- | --- | --- | --- |
| **Community challenges** | A tag + goal + window, detected locally | posts by tag | M | Very Hive-native |
| **Crew codes** | Shareable local challenge; friends compare | encoded local | M | No backend, opt-in |
| **Hive Circle "your people"** | Top supporters, reply partners, mutuals | chain | M | Relationship, not points |
| **Co-op community goals** | "This community wants 20 new posts this week" | posts | M | Needs an owner-defined source |
| **Curator thank-you card** | Notify an author of their top supporters | chain | S | Gratitude loop |

### G. Play

| Idea | What it does | Data | Effort | Notes |
| --- | --- | --- | --- | --- |
| **Higher/Lower** | Fast comparison game | live data | S–M | Great session loop |
| **Peg predictor** | Daily HBD direction/range guess, scored locally | markets | S | No money at stake |
| **Guess the payout** | Predict a post's payout before it lands | chain | S | Fun for curators |
| **Chain trivia** | Daily quiz with explanations | static | S | Pairs with field notes |
| **Mystery account** | Weekly "who is this?" from public stats | chain | M | High authoring cost |

---

## 6. What not to do

The fastest way to make a trustworthy financial tool feel cheap is to copy a
mobile-game playbook. Avoid:

- **Points for spending.** No rewards for transfers, trades, power-ups or votes.
  It turns a wallet into a casino.
- **Public global leaderboards.** They violate the "no site-controlled ranking"
  principle, shame small accounts and invite gaming. Use private progress or
  opt-in crew codes.
- **Loss-averse streaks.** "You'll lose your 47-day streak" is coercion. Use
  grace days, weekly rhythms and neutral language.
- **Fake scarcity and FOMO timers.** No "only 3 spots left" unless it is true.
- **Variable-reward loops.** No loot boxes, spin wheels or random drops tied to
  engagement.
- **Notification guilt.** No "We miss you" or "Your friends are waiting."
- **Gamified moderation.** Do not reward mass downvotes, reports or flagging.
- **Vanity metrics as goals.** Do not optimise for page views at the expense of
  task completion.
- **Gating core features behind progress.** Unlock cosmetics, never the wallet,
  governance or composer.
- **Claiming chain verification for local state.** Label local stamps clearly.

A useful test for any idea: *If the game layer disappeared tomorrow, would the
underlying action still be worth doing?* If yes, it is a good candidate. If the
action only exists to feed the game, cut it.

---

## 7. Architecture sketch (local-first)

### Services and data

```
src/services/gamification/
  progress.js      // versioned local store, event log, export/import
  trails.js        // declarative trail definitions + evaluator
  passport.js      // pure derivation from account/history/posts
  fieldWord.js     // word list, scoring, share text, daily seed
  briefing.js      // deterministic "today" model
  higherLower.js   // round generation from cached chain reads
src/data/gamification/
  fieldWords.js    // curated 5-letter words + definitions
  onThisDay.js     // month-day -> historical note
  specimens.js     // Cabinet entries
  seasons/*.json   // season definitions
src/stores/gamification.js   // Pinia façade over progress.js
src/components/gamification/
  FieldWordCard.vue
  PassportGrid.vue
  TrailMap.vue
  BriefingWidget.vue
  HigherLowerGame.vue
```

### Rules

- **Pure models, thin loaders.** Follow the `wrapped.js` pattern: shaping
  functions are pure and testable; the async wrapper is small.
- **One storage namespace.** `banksia_progress_v1:<account>` and a guest key.
  Cap the event log (e.g. 500 entries) and wrap every read/write in try/catch.
- **Deterministic daily content.** Seed from `YYYY-MM-DD` with a small stable
  hash (FNV-1a). No `Math.random` for anything a user might compare with a
  friend.
- **No new polling.** Piggyback on existing reads and caches. The briefing can
  reuse the dashboard's cached chain reads.
- **Event hooks.** `router.afterEach` records visits; action services emit a
  small local event on vote, follow, comment, publish, queue, delegate, witness
  vote, proposal vote, theme publish and moderation change. Keep the payload
  minimal.
- **Share cards.** Reuse `ShareCardActions.vue` and the canvas helpers in
  `wrappedCard.js` / `vibeCard.js` rather than inventing a new image pipeline.
- **Accessibility.** Every game state has a text equivalent; Field Word uses
  letter marks as well as color; all motion respects `prefers-reduced-motion`;
  keyboard play is first-class.
- **Privacy.** Nothing leaves the browser unless the user explicitly shares.
  No analytics on individual progress without opt-in.

### Where it plugs into existing surfaces

| Surface | Hook |
| --- | --- |
| `src/services/dashboardLayout.js` | register `briefing` and `trail` widgets |
| `src/components/CommandPalette.vue` | "Play Field Word", "Continue trail", "Open passport" |
| `src/components/onboarding/AccountWelcome.vue` | link to the first trail and passport |
| `src/pages/account.vue` | passport tab next to Wrapped / Vibe |
| `src/pages/themeWall.vue` | collection state and remix lineage |
| `src/components/share/ShareCardActions.vue` | share Field Word, passport, recap |
| `src/pages/wrapped.vue` | growth rings and a season banner |

---

## 8. Phased rollout

### Phase 1 — the daily hook (1–2 weeks)

- `progress.js` + `gamification` store
- Field Word page, card, stats and share text
- Daily Briefing widget (v1: weather, on-this-day, one suggestion, needs-you)
- Chain Passport v1 with 10 chain stamps and a share card
- Tests for daily determinism, storage, passport derivation

**Success signal:** Field Word plays per day; briefing widget retention;
passport page views; share downloads.

### Phase 2 — the guided app (2–3 weeks)

- Field Trails: Explorer, Creator, Curator
- Trail map page and Command Palette entry
- HPUD detection, banner and stamp
- Weekly recap v1 (mini-Wrapped)
- Account Welcome integration

**Success signal:** first-session trail completion; unique routes per account;
draft-to-publish rate.

### Phase 3 — play and community (3–4 weeks)

- Higher/Lower
- The Cabinet (12 specimens)
- Community challenges v1 (tag + window)
- Season v1 (Stewardship or Curation)
- Crew codes (optional, if there is demand)

**Success signal:** session length on `/play`; challenge participation; share
volume; qualitative feedback.

### Phase 4 — polish and identity (ongoing)

- Growth rings
- Skin collection and badge frames
- Seasonal Vibe templates
- Accessibility audit, reduced-motion pass, export/import
- Content rotation

---

## 9. Measuring success without becoming the thing we avoid

The app has no product backend, and that should not change for gamification.
Use what exists:

- **Activation:** share of new accounts that complete at least one trail step in
  the first session.
- **Discovery:** unique routes visited per account per month.
- **Ritual:** weekly returning users; briefing opens; Field Word plays.
- **Creation:** drafts created → published; monthly writing-goal completion.
- **Governance:** witness and proposal page views per session.
- **Sharing:** card downloads and share-intent clicks.
- **Guardrails:** no increase in failed or abandoned signing flows, no
  accessibility regressions, no support load from confusing states, no reports
  of feeling pressured.

Prefer cohort and task-completion measures over raw page views. A user who
completes a trail and publishes once is worth more than ten idle visits.

---

## 10. Open questions

1. **Daily or weekly?** The audience is power users, not a daily consumer crowd.
   Should the primary rhythm be a Friday recap and a Monday governance check
   rather than a daily streak?
2. **How far can social go without a backend?** Crew codes and share cards are
   safe. Anything resembling a live leaderboard needs a server and a privacy
   story. Is that in scope?
3. **HiveBuzz integration?** `badges.js` already reads HiveBuzz level data.
   Should the passport show HiveBuzz level progress, or stay independent?
4. **Cosmetics only?** The safest reward is recognition and visual identity. Is
   there any appetite for real (non-monetary) perks, such as early access to a
   feature or a featured profile slot? (The latter risks becoming a ranking.)
5. **Naming and voice.** "Field Guide", "Passport", "Trails", "Cabinet",
   "Field Word" form a coherent naturalist vocabulary. Is that the right tone,
   or does it read as too literary for a wallet?
6. **The homepage question.** Should any of this appear on `/`, or stay in a
   dedicated "Play" or "Field Guide" area so the explorer remains an instrument
   first?

---

## Appendix: the one-paragraph pitch

Banksia is a field guide to a living chain. Gamification should feel like
fieldwork, not a casino: trails to walk, notes to collect, a passport to stamp,
a daily word to solve, a season to join. Every reward is a clearer view of
something real — your HP, your first post, your witness vote, your community's
week. Nothing is purchased, nothing is lost, and nothing leaves your browser
unless you choose to share it. That is a kind of sticky that a Hive user can
respect.
