# Full post views — UX and functionality review

Date: 2026-12-03
Status: research + brainstorm, with Slices A and B shipped and the implemented parts of C delivered (report/flag excluded)
Scope: the canonical Hive post page, quick look, blog-host post, short-form post,
feed cards, and the comment thread around them.

This is a product/UX pass, not a redesign brief. It records what the current
surfaces do well, where they lose readers or actions, how the Hive and
mainstream competition handles the same jobs, and a prioritised menu of changes.
Competitor features change frequently; the comparison is directional, based on
public docs/announcements and the common 2026 behaviour of each product.

---

## 1. The surfaces we actually ship

| Surface | Route / trigger | Main file | Job |
| --- | --- | --- | --- |
| Canonical post | `/@author/permlink`, `/:tag/@author/permlink` | `src/pages/post.vue` | Read the post, understand its on-chain context, vote/reply/share/reblog, browse the discussion |
| Quick look | `?peek=author/permlink` from any card | `src/components/PostPeek.vue` | Decide whether to open a post without leaving the feed |
| Blog-host post | `*.banksia.io` / custom domain | `src/pages/blog/BlogPost.vue` | Read-only publication page for an account blog; routes engagement back to the apex |
| Short-form post | `/shorts/:format/@author/permlink` | `src/pages/ShortFormPost.vue` | Read a Snap/Wave/Moment, reply inline, browse replies |
| Feed card | browse, home, community, profile, blog | `src/components/postPreview.vue`, `ShortFormCard.vue`, `HomePostRow.vue`, `BlogPostCard.vue` | Scan, compare, open, quick-look |
| Comment thread | inside the canonical post | `src/components/comments.vue`, `comment.vue`, `postFooter.vue` | Discuss, sort, filter, reply, vote, edit/delete |
| Supporting dialogs | reply, share, votes, metadata, tip, post preview | `CommentForm.vue`, `shareButtons.vue`, `votesDialog.vue`, `postDialog.vue`, `tipButton.vue` | Complete an action without leaving the reading context |

The important design decision already made: **the canonical post is content-first**
(`docs/workstreams/W9-post-reading.md`). There is no full profile banner, comments
are lazy-loaded, and the sidebar carries the on-chain facts. That is the right
base to build on.

---

## 2. What is already strong

These should be preserved, not rewritten.

- **Content-first hero.** Community/category, date, edited state, title, author,
  reputation, reading time, word count, comments and reblogs are all above the
  body (`src/pages/post.vue`).
- **On-chain transparency.** The sidebar exposes published/edited dates,
  community, tag, app, votes, payout, beneficiaries and reward notices, plus a
  full JSON metadata popup. This is better than most Hive front ends.
- **Moderation is explainable.** It labels/collapses rather than silently
  deletes, offers "Show anyway", explains reasons and lets the reader ignore
  voters or authors (`src/components/moderation/ModerationNotice.vue`).
- **Safety.** Body HTML is sanitised, iframes are host-allowlisted, phishing
  links are defanged, image proxying and responsive images are already handled
  (`src/components/render.vue`).
- **Vault / membership.** Long-form posts and blog posts both split public and
  locked bodies, support owner preview, device grants and restore
  (`src/pages/post.vue`, `src/pages/blog/BlogPost.vue`).
- **SEO and social metadata.** Article JSON-LD, canonical-to-apex-blog logic,
  paywall markup, not-found noindex, and blog-host metadata are already in place.
- **Performance discipline.** Comments are collapsed until requested, the post
  renderer is lazy, the lead image is measured before paint, and feed cards use
  lazy images.
- **Accessibility baseline.** One `h1` per page, skip link, route focus and
  announcements, keyboard `j`/`k` feed movement, named icon controls, and axe
  coverage from W162/W173.
- **Quick look exists.** A right-side reading sheet with route state (`?peek=`)
  is a genuine differentiator versus the heavier Hive front ends.

---

## 3. Findings

Severity: **P0** = broken/confusing, fix in the next pass; **P1** = clear
engagement or reading loss; **P2** = differentiator / larger investment.

### 3.1 Reading experience

| # | Finding | Severity | Evidence / detail |
| --- | --- | --- | --- |
| R1 | No reading progress, table of contents, or section navigation on long posts. | Done (Slice B) | Long-form bodies can run thousands of words; the post page now builds a TOC from rendered `h2`/`h3` headings and shows a reading-progress bar. |
| R2 | No reader controls on the apex post (font size, measure, line height, theme). | Partial (Slice C) | `ReaderTools.vue` adds text size, line spacing and reading width; a reader theme switch is still open. |
| R3 | No "Listen" / text-to-speech, and no translate affordance. | Partial (Slice C) | Listen now uses `speechSynthesis` with chunking and a stop control; translation remains open. |
| R4 | The hero does not surface a cover image; lead images render inside the body. | P2 | Works for many posts, but image-led posts lose the visual hierarchy that `BlogPost.vue` gets from `blog-post__cover`. |
| R5 | Relative timestamps are static until refresh. | P2 | `timeDelta()` / `moment.fromNow()` in `post.vue`, `comment.vue`, `PostPeek.vue`, `ShortFormPost.vue`. A post "2 minutes ago" still says that an hour later. |
| R6 | On mobile, the sidebar (author, details, actions, external links) renders **before** comments. | Done (Slice A) | `post.vue` now orders `article → comments → sidebar → similar` below 1024px. |
| R7 | The end of the article has no clear "what next" moment. | Done (Slice B) | The new `.post-after` card adds the author, follow, tip, bookmark, inline reply, comments jump and "More from @author". |
| R8 | Related posts are only "Similar posts" from HiveSense, at the very bottom, with no loading/error state. | P2 | `loadSimilarPosts()` fails silently and hides the section. No "More from @author", no community context. |
| R9 | Portfolio/collection badges are labels, not navigation. | Deferred | The metadata carries boolean `collection`/`portfolio` flags, not a stable collection id or ordered list; resolving a collection page needs an authoring convention first. |
| R10 | Reading time is computed at 200 wpm and word count includes Markdown syntax. | P2 | `wordCount` strips HTML but not Markdown. Fine as an estimate; the copy should not imply precision. |

### 3.2 Actions and engagement

| # | Finding | Severity | Evidence / detail |
| --- | --- | --- | --- |
| A1 | Voting is always two-step: click up/down, then confirm in the weight composer. | Done (Slice A) | `vote.vue` now has an opt-in `quickVote` path: a first upvote sends the saved weight in one click; the tune button opens the composer, and downvotes remain deliberate. |
| A2 | No bookmark / save / reading list anywhere. | Done (Slice B) | `src/services/bookmarks.js` is a local-first, per-account/guest reading list; `BookmarkButton.vue` and `/saved` cover post, quick look, feed cards and short form. No chain write. |
| A3 | No follow/subscribe author action on the post page. | Done (Slice B) | `FollowButton.vue` reuses the cached following list and `followOperation`; it is on the author card, end-of-post block and quick look. |
| A4 | No "notify me of replies" subscription for a post or comment. | Deferred | Banksia only uses `notify` for `setLastRead`; there is no post-level reply subscription in the current Hive/Hivemind surface. Adding a private `custom_json` would not interoperate with other front ends. |
| A5 | The main post has no report/flag action. | Deferred | `postFooter.vue` has "Report to community", but the canonical post does not use `postFooter`. This was intentionally left out of Slice A: the existing action is a standard Hivemind `community` / `flagPost` custom_json (a 1–120 character note to community moderators), not a new moderation level. Product chose not to expand reporting. |
| A6 | No quick mute/hide author outside a moderation decision. | P1 | `ModerationNotice` exposes "Always hide" only when a decision includes that override. There is no general "Mute @author" in a post menu. |
| A7 | Tip is buried in the sidebar "Actions" card. | P1 | `tipButton.vue` is strong (HBD/HIVE/Lightning rails) but not in the hero and absent from comments. Tips at the moment of appreciation convert better. |
| A8 | Share is a custom dialog with four networks and no native share. | Done (Slice A) | `shareButtons.vue` now uses `navigator.share` when available and adds Telegram, LinkedIn and Bluesky. |
| A9 | Share URL construction has real bugs. | Done (Slice A) | `src/utils/shareLinks.js` encodes each value once, strips `?peek=`, and removes the malformed Reddit/Facebook URLs. |
| A10 | No quote/crosspost, only reblog. | Partial (Slice C) | `shareButtons.vue` now has quote intents for X, Bluesky and Mastodon; a first-class on-chain quote remains a separate protocol decision. |
| A11 | No "promote"/boost action. | P2 | PeakD has promotion; optional for Banksia's calmer brand. |
| A12 | The hero "N comments" button only scrolls; it does not load comments. | Done (Slice A) | `scrollToComments()` now calls the comments component's `start()`, sets `#comments`, and then scrolls. |
| A13 | No inline comment composer at the end of the article. | Done (Slice B) | The `.post-after` card opens the existing `CommentForm` inline; preview and Ctrl+Enter still work. |
| A14 | Comment tips are missing. | P2 | `postFooter.vue` compact has reply, payout, vote, more; no tip. |
| A15 | No per-comment share/copy link in the comment menu. | P2 | The time link goes to the comment's own post page, but there is no explicit "Copy link" or "Share" action. |
| A16 | No "top comment" preview to seed the discussion. | P2 | Comments are intentionally collapsed. A one- or two-comment teaser could raise participation without loading the whole tree. |

### 3.3 Comment thread UX

| # | Finding | Severity | Evidence / detail |
| --- | --- | --- | --- |
| C1 | Flat pagination can cut through the middle of a thread. | P1 | `flattenDiscussion()` returns a depth-tagged flat list; `comments.vue` slices `visibleCount` by 30. The next page may start mid-conversation. Users cannot collapse a single thread or "continue this thread". |
| C2 | Sort applies inside each sibling group, not globally. | P2 | `flattenDiscussion()` sorts replies for each parent. "Newest" therefore means "newest reply under each parent", not a globally newest list. The UI does not explain this. |
| C3 | No thread-level collapse/expand, no "jump to parent". | Done (Slice B) | `discussionVisibility` + `comment.vue` collapse a thread and report hidden replies; `comments.vue` adds collapse-all/expand-all. "Jump to parent" remains a follow-up. |
| C4 | New comments are not inserted optimistically. | P1 | `onCommentPosted()` schedules a refresh after 4.5s (`comments.vue`). The author waits for a chain read; the dialog closes and the count increments, but the comment is not visibly there. |
| C5 | Comment composer has no @mention/community/tag autocomplete. | P1 | `CommentForm.vue` is a plain textarea with a Markdown toolbar. Hive is a social graph; typing handles manually is a 2016 experience. |
| C6 | Comment drafts are not persisted. | P2 | Closing the dialog loses the text. A local draft (per post) is cheap and expected in 2026. |
| C7 | Edited comments are not labelled. | P2 | `comment.vue` shows author, rep, time and reply count; no "edited" state even though `last_update` exists. |
| C8 | No "author replied" or "you replied" marker. | P2 | Helps readers follow a conversation, especially in a flat list. |
| C9 | The "Back to post" control only appears after every comment is loaded. | P2 | `comments.vue` footer. A sticky "Back to post" / "N new" bar would be more useful. |
| C10 | The comment menu nests an interactive `reblog` button inside a clickable `q-item`. | P2 | `postFooter.vue` more-menu: `<q-item clickable>` wrapping `<reblog>`. Nested interactive controls create ambiguous click targets and screen-reader noise. |
| C11 | Comment count can differ between hero and thread. | P2 | Hero uses `post.children`; thread uses `countDiscussion()` after `bridge.get_discussion`. Usually equal, but deleted/hidden comments can diverge without explanation. |

### 3.4 Quick look

| # | Finding | Severity | Evidence / detail |
| --- | --- | --- | --- |
| Q1 | Quick look does not handle Vault / members-only content. | Done (Slice A) | `PostPeek.vue` splits the public teaser lazily and shows a locked-section callout; unlock stays on the full post. |
| Q2 | Quick look has no tags, tip, share, reblog, edit, report or more menu. | P1 | It has vote, votes popup, comments link, payout, open full post. That is a read-only preview, not a decision surface. |
| Q3 | No comments preview or inline reply. | P1 | The comments link leaves the feed and opens the full post. A "Top reply" + reply box would keep the reader in place. |
| Q4 | No author follow, no "more from author". | Partial (Slice B) | The quick look now has a follow button; "More from @author" lives on the full post's end-of-post card rather than inside the peek. |
| Q5 | Quick look is hard to discover. | P2 | `postPreview.vue` uses a small eye icon at the start of the footer. If this is a differentiator, it should be more visible (hover overlay / labelled button / keyboard shortcut). |
| Q6 | No "remember my place" when switching between peek and full post. | P2 | Opening the full post resets to the top; returning to the feed may lose the card position. |

### 3.5 Blog-host post (`*.banksia.io`, custom domains)

| # | Finding | Severity | Evidence / detail |
| --- | --- | --- | --- |
| B1 | Read-only is deliberate, but there is no follow/subscribe CTA for non-Vault blogs. | P1 | The footer has "Read on Banksia", "Tip", "Comment on Hive", "Share". A publication reader has no way to follow the writer without leaving. |
| B2 | No TOC / reading progress, even though publication readers expect it. | P1 | `BlogPost.vue` is clean but static. Ghost themes commonly ship both. |
| B3 | No author bio, "more from this blog", or related posts. | P1 | The byline is just avatar/name/date. `BlogPostCard` exists for listings but is not reused at the end of a post. |
| B4 | No discussion embed; comments are a link to the apex. | P2 | Deliberate to keep the blog read-only. A teaser ("3 comments on Hive") with a link would set expectations. |
| B5 | No subscription/email capture above the fold. | P2 | Membership/Vault is supported, but ordinary blog follow/subscribe is not. |
| B6 | `BlogPost` has no moderation notice. | P2 | If a blog post is moderated, the read-only host has no disclosure. Verify whether `blog.loadPost` filters; if not, reuse `ModerationNotice`. |

### 3.6 Short-form post

| # | Finding | Severity | Evidence / detail |
| --- | --- | --- | --- |
| S1 | No moderation notice on the root post or replies. | P1 | `ShortFormPost.vue` does not use the moderation mixin/notice, unlike `ShortFormCard.vue`. A snap can be labelled in the feed but not on its own page. |
| S2 | Reply lists are not paginated or collapsible. | P1 | `replies` are rendered in full. A popular snap can produce a very long page. |
| S3 | No share, bookmark, follow, report or tip. | P1 | The footer has vote, reblog, sats zap, replies, payout, raw post. |
| S4 | No thread context / parent chain. | P2 | Only a "Part of container" note is shown. A reader cannot walk up the conversation. |
| S5 | No poll/quote-thread rendering. | P2 | InLeo treats these as core thread features; Hive custom_json polls may appear in the wild. |
| S6 | Relative age is static. | P2 | `moment.fromNow()` in `ShortFormPost.vue` without a ticking clock. |

### 3.7 Mobile

| # | Finding | Severity | Evidence / detail |
| --- | --- | --- | --- |
| M1 | Comments sit below the entire sidebar. | P0 | Same as R6. On a phone, a reader finishes the article and then scrolls through author, details, actions and external links before reaching the discussion. |
| M2 | No sticky bottom action bar on the post page. | P1 | Vote/reply/share/save disappear as soon as the hero scrolls away. Most social readers expect a persistent action rail. |
| M3 | The hero action row can wrap into several rows on narrow screens. | P2 | `post-hero__actions` wraps. Test at 320/360/390px with the vote composer open. |
| M4 | Sidebar metadata is long on mobile. | P2 | Three cards plus external links duplicate facts already in the hero. Consider an accordion ("Post details") on phones. |
| M5 | Quick look is full-screen on mobile but has no pull-to-dismiss/swipe affordance. | P2 | Quasar dialog handles Esc/back; a visible drag handle would feel native. |
| M6 | Share uses a custom dialog instead of the platform share sheet. | P1 | `BlogPost.vue` uses `navigator.share`; `post.vue` should too. |

### 3.8 Accessibility and semantics

| # | Finding | Severity | Evidence / detail |
| --- | --- | --- | --- |
| X1 | The comments count is a button styled as a link, but it does not perform the promised navigation/loading. | P0 | Same as A12. The accessible name says "N comments"; the action only scrolls. |
| X2 | Tag ignore toggles are ~18px (`post-tag-toggle`) and 24px (`post-card__tag-ignore`). | P2 | WCAG 2.2 target size is 24×24 minimum; the post-page toggle is smaller. |
| X3 | The more-menu nests a button inside a clickable item. | P2 | Same as C10; screen readers may announce two actions for one row. |
| X4 | Decorative icons in `postFooter` menu lack `aria-hidden`. | P2 | Minor; the labels carry the meaning. |
| X5 | Reader-facing relative times are not live regions. | P2 | Not required, but a ticking "3m ago" can be distracting if announced; keep `title` absolute. |
| X6 | No "skip to comments" link on the post page. | P2 | A long article with a skip link directly to `#comments` would help keyboard/screen-reader readers. |

### 3.9 Trust, safety, and moderation

| # | Finding | Severity | Evidence / detail |
| --- | --- | --- | --- |
| T1 | Main post report path missing. | Deferred | Same as A5. The existing `flagPost` community note was deliberately not surfaced here. |
| T2 | Quick look Vault gap can misrepresent paid content. | P0 | Same as Q1. |
| T3 | Short-form post has no moderation notice. | P1 | Same as S1. |
| T4 | No "why am I seeing this" on an unmoderated post. | P2 | Moderation is explainable only when a decision exists. A small "Manage filters" link in the post menu would make the system discoverable. |
| T5 | Blog-host moderation disclosure is unverified. | P2 | Same as B6. |

### 3.10 SEO, discovery, and social

| # | Finding | Severity | Evidence / detail |
| --- | --- | --- | --- |
| D1 | Article JSON-LD is strong but incomplete. | P2 | Add `wordCount`, `commentCount`, `keywords`, `author.sameAs`, `BreadcrumbList`, and `discussionUrl` once comments are loaded. |
| D2 | No RSS/Atom for the main site, author, tag or community. | P2 | The blog host has RSS; the explorer does not. A reader who wants to follow a tag has no feed. |
| D3 | No "share as quote" / cross-post intent. | P2 | X/Bluesky/Mastodon intents are cheap. |
| D4 | `?peek=` URLs are not clearly canonicalised. | P2 | The underlying post canonical is set, but verify crawlers never index the peek query as a separate page. |

---

## 4. Competitor comparison

Legend: ✅ present and prominent · ◐ partial / buried / theme-dependent · ❌ absent.
This is directional, not a live audit of every release.

### 4.1 Hive front ends

| Capability | Banksia | PeakD | Ecency | Hive.blog | InLeo | DBuzz / 3Speak |
| --- | --- | --- | --- | --- | --- | --- |
| Vote weight control | ✅ (two-step) | ✅ | ✅ | ✅ | ✅ | ◐ |
| One-click vote | ❌ | ◐ | ✅ | ◐ | ✅ | ✅ |
| Downvote | ✅ | ✅ | ✅ | ✅ | ◐ | ◐ |
| Bookmark / save | ❌ | ✅ server bookmarks | ✅ + reply notification | ❌ | ✅ | ◐ |
| Follow author from post | ❌ | ✅ | ✅ | ✅ | ✅ | ◐ |
| Subscribe to replies | ❌ | ◐ | ✅ via bookmark | ❌ | ✅ notifications | ❌ |
| Tip / zap | ✅ sidebar | ✅ | ✅ | ◐ | ✅ | ✅ |
| Reblog / repost | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Quote post | ❌ | ◐ | ◐ | ❌ | ✅ threads | ◐ |
| Comments: sort/filter | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Comments: collapse threads | ❌ | ✅ | ✅ | ◐ | ✅ | ◐ |
| Comments: mention autocomplete | ❌ | ✅ | ✅ | ◐ | ✅ | ◐ |
| Report / flag | ❌ main post | ✅ | ✅ | ✅ | ✅ | ◐ |
| Reading progress / TOC | ❌ | ◐ | ◐ | ❌ | ◐ | ❌ |
| TTS / translate | ❌ | ❌ | ✅ | ❌ | ◐ | ❌ |
| Reader width/font controls | ❌ | ◐ | ◐ | ❌ | ◐ | ❌ |
| Quick preview without leaving feed | ✅ unique | ◐ | ◐ | ❌ | ◐ | ◐ |
| Polls | ❌ | ✅ hPolls | ◐ | ❌ | ✅ | ◐ |
| Vault / membership paywall | ✅ | ◐ | ◐ | ❌ | ✅ premium | ❌ |

**Read:** Banksia's differentiators are on-chain transparency, moderation
explainability, quick look, and Vault. Its gaps versus Hive peers are the
retention basics: save, follow, subscribe, thread control, mention autocomplete,
and a report path on the main post.

### 4.2 Beyond Hive

| Capability | Banksia | Medium | Substack | Ghost | dev.to / Hashnode | Reddit | X / Bluesky / Warpcast |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Save / bookmark | ❌ | ✅ reading list | ◐ | ◐ | ✅ | ✅ save | ✅ (Bluesky shipped private saved posts) |
| Follow / subscribe | ❌ | ✅ | ✅ email | ✅ email | ✅ | ✅ | ✅ |
| Claps / reactions beyond a vote | ❌ | ✅ multi-clap | ✅ likes | ◐ | ✅ reactions | ◐ awards | ✅ likes |
| Highlights / annotations | ❌ | ✅ | ◐ | ◐ | ◐ | ❌ | ❌ |
| TOC / reading progress | ❌ | ◐ | ◐ | ✅ via themes | ✅ TOC | ❌ | ❌ |
| Comments | ✅ | ✅ responses | ✅ | ✅ native | ✅ | ✅ nested | ✅ nested |
| Thread collapse / continue | ❌ | ◐ | ◐ | ◐ | ◐ | ✅ | ✅ |
| Quote / repost with comment | ❌ | ◐ | ✅ restack + note | ◐ | ◐ | ◐ | ✅ |
| Share sheet / native share | ◐ custom dialog | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| TTS / audio | ❌ | ◐ | ✅ podcast | ◐ | ◐ | ❌ | ❌ |
| Paywall / membership | ✅ Vault | ✅ | ✅ | ✅ | ◐ | ◐ | ◐ |
| Related / more from author | ◐ HiveSense only | ✅ | ✅ | ✅ | ✅ | ◐ | ✅ algorithmic |
| Mobile sticky actions | ❌ | ◐ | ◐ | ◐ | ◐ | ✅ | ✅ |
| Moderation transparency | ✅ strong | ◐ | ◐ | ◐ | ◐ | ✅ | ✅ labels |

**Read:** The mainstream pattern is not "more features on the article"; it is a
tight loop of **read → keep → follow → respond → return**. Banksia currently
optimises the first step and the on-chain proof, but not the loop.

---

## 5. Brainstorm: what a "full post view" could become

### North star

> **The calm on-chain reading room.** Fast to scan, deep to read, easy to keep
> and answer — with the chain visible when you want it, never in the way.

Three principles:

1. **Reading is the product.** Every chrome element should earn its space
   against the text.
2. **The next action should be one tap, not a hunt.** Save, follow, reply and
   tip belong at the point of appreciation.
3. **The chain is context, not clutter.** Keep the transparency, but move it
   behind a disclosure on phones and keep the hero for the human story.

### Idea menu

#### Tier 1 — friction removal (high impact, low/medium effort)

1. **One-click vote with an optional weight adjust.** Click the vote button to
   send the saved default; a small chevron or long-press opens the weight
   composer. Keep the composer for power users.
2. **Save / bookmark.** Local-first (IndexedDB/localStorage) with a `/saved`
   page and an export/import path. Do not invent a chain protocol until readers
   ask for cross-device sync. If sync is needed later, use a namespaced
   `custom_json` behind the existing queue.
3. **Follow / mute author on the post.** Native `follow` custom_json for follow;
   local moderation for mute. Put both in the author card and the post's "more"
   menu.
4. **Report / flag in the post menu.** Reuse `postFooter.vue`'s community report
   flow. Include "Mute @author" and "Manage filters" in the same menu.
5. **Make the comment count work.** `scrollToComments()` should set
   `#comments`, call the comments component's `start()`, and only then scroll.
   Alternatively, auto-load the first page on desktop and keep the "Load
   comments" button on mobile.
6. **Move comments above the sidebar on mobile.** Article → comments → a
   collapsible "Post details" block → similar posts.
7. **Fix share.** Use `navigator.share` with a clipboard fallback; build URLs
   from `window.location.href` (or the canonical URL), `encodeURIComponent` the
   title, and add Telegram/WhatsApp/LinkedIn/Mastodon/Bluesky intents if cheap.
   Add a one-click "Copy link" in the hero.
8. **End-of-post block.** Author mini-card with follow + tip, "More from
   @author", and a single "Join the conversation" CTA that focuses the inline
   composer.
9. **Inline reply composer.** Render `CommentForm` at the end of the article
   (collapsed to a one-line prompt) instead of only in a dialog.
10. **TOC + reading progress for long posts.** Auto-build from `h2`/`h3`; show
    on desktop as a slim rail and on mobile as a "Contents" button. Add a 2px
    progress line under the header.

#### Tier 2 — differentiators (medium effort)

11. **Reader controls.** Font size, measure (narrow/comfortable/wide), line
    height, and a warm/sepia option. Persist per reader. Reuse the existing
    `--fs-*` and `--radius-*` tokens; do not invent a second type system.
12. **Listen (TTS).** Web Speech API first (no server, no cost), with a clear
    "generated audio" label and a stop control. Add translation as a separate,
    explicit action.
13. **Highlights.** Select text → highlight locally; store the quote, range and
    post key. A "Highlights" tab on the saved page. Optional: export a quote as
    a comment/repost.
14. **Comment thread controls.** Collapse/expand a thread, "Continue this
    thread" for deep replies, per-thread load more, and a sticky "N new
    comments" bar. Keep the flat renderer but add thread metadata.
15. **Mention autocomplete.** A lightweight `@` and `#` autocomplete in
    `CommentForm` using the existing account/community search. This is the
    highest-value composer improvement.
16. **Reply notifications.** Add "Notify me of replies" using the existing
    `notify` custom_json and inbox. Default off; remember the choice.
17. **Tip at the point of appreciation.** A tip icon in the hero actions and in
    each comment's more-menu. Keep the existing HBD/HIVE/Lightning dialog.
18. **Collection / portfolio navigation.** Make the badges links to a real
    collection/portfolio page. A "next in this collection" footer is a strong
    reading-retention feature.
19. **Community context card.** A compact "In <community>" card with join/leave
    and the community's rules link. This turns a post into a community entry
    point.
20. **More from author / related.** Replace the single HiveSense list with two
    shelves: "More from @author" (chain read) and "Related" (HiveSense).

#### Tier 3 — ambitious (larger investment)

21. **AI reading aids.** TL;DR, "explain this section", translate, or ask a
    question about the post. Must be explicit, sourced and dismissible; do not
    send private/Vault content anywhere.
22. **Offline reading / PWA save.** Cache the post body and images for saved
    posts.
23. **Quote posts.** A `comment` whose body quotes the target, or a namespaced
    `custom_json` if a first-class quote is needed. Until then, a "Quote on
    Bluesky/X" intent is a cheap approximation.
24. **Live discussion / reading rooms.** A "read together" or live comment
    mode for events; probably out of scope for the calm brand.
25. **Cross-post to other networks.** X, Bluesky, Mastodon, Nostr intents from
    the share sheet. Keep Hive as the canonical source.
26. **Personalised "for you" after the post.** A small, explainable shelf based
    on tags/communities the reader follows. Avoid engagement-bait ranking.

---

## 6. Recommended pass

Do not try to ship the whole menu. Split it into three workstreams, each with a
clear acceptance gate.

### Slice A — "Remove the friction" (P0, 1–2 days)

**Status: implemented in this pass, except report/flag (excluded by product
decision; no new moderation surface was added).**

| Change | Files | Acceptance |
| --- | --- | --- |
| Comment count loads the thread | `post.vue` | Clicking "N comments" sets `#comments`, starts the read, and scrolls to the first comment. Deep link still works. |
| Mobile order: article → comments → details | `post.vue` CSS | At 390px, the first comment is reachable before the author/details cards. No horizontal overflow. |
| Share correctness + native share | `shareButtons.vue`, `src/utils/shareLinks.js`, `post.vue` | Copy uses the canonical URL; titles are encoded; `navigator.share` is used when available; Reddit/Facebook URLs are valid. |
| Quick look Vault handling | `PostPeek.vue` | A members-only post shows the public body plus the locked-section CTA, or a clear "Open full post to unlock" state. No partial/leaked body. |
| One-click vote option | `vote.vue` | A default click sends the saved weight; the tune button opens the composer. Existing votes and direction changes still use the composer. |
| Short-form moderation | `ShortFormPost.vue` | Root and replies use the same moderation notice/decision as `ShortFormCard.vue`. |

Implementation notes:

- `post.vue` passes a `ref` to `comments.vue` and calls `start()` before
  scrolling, so the count no longer leads to a second "Load comments" click.
- The mobile grid now orders `article → comments → sidebar → similar`.
- `shareButtons.vue` is rebuilt on `src/utils/shareLinks.js`, which strips HTML
  from titles, removes `?peek=`, encodes each value once, adds Telegram,
  LinkedIn and Bluesky, and exposes the native share sheet where available.
- `PostPeek.vue` detects `banksia_vault`, lazily splits the public body, and
  never renders the raw seed body for a section-mode Vault post. Unlock stays on
  the full post page to avoid duplicating the entitlement state machine.
- `vote.vue` gains an opt-in `quickVote` prop (enabled on the post page, quick
  look and short-form post) and a visible tune button for the weight composer.
- `ShortFormPost.vue` now uses the shared moderation mixin and notice for both
  the root post and every reply.
- Report/flag on the main post is deliberately **not** included. The existing
  community report is a standard Hivemind `custom_json` (`community` /
  `flagPost`) that sends a note to community moderators; it is not a new
  moderation level, but product chose not to expand reporting here.

Verification for this pass:

- `bun run lint` — clean (ESLint, theme tokens and ARIA labels).
- Targeted unit tests — `vote-control.spec.js`, `share-links.spec.js`,
  `post-peek.spec.js`, `short-form.spec.js`, `post-preview.spec.js`: passing.
- `bun run build` — succeeds.
- Targeted Playwright — `peek.spec.js`, `peek-layout.spec.js`, `vote.spec.js`
  and the new `post-view.spec.js`: 15/15 passing.
- The full unit suite — 359 files / 3,377 tests passing after the dashboard
  working-tree changes settled.

### Slice B — "Keep and follow" (P1, 3–5 days)

**Status: implemented in this pass.**

| Change | Files | Acceptance |
| --- | --- | --- |
| Save/bookmark + `/saved` | new `src/services/bookmarks.js`, `pages/saved.vue`, card/post actions, router | Save/unsave is instant, persists across reloads, and lists saved posts with author/title/time. No chain write. |
| Follow author | `post.vue`, `PostPeek.vue`, `src/components/FollowButton.vue` | Follow queues the native `follow` op through the existing queue; guests are sent to sign in. Mute remains in the existing moderation settings rather than a new post menu. |
| TOC + reading progress | `post.vue`, `render.vue` or a new `PostProgress.vue` | Long posts get a TOC from headings and a progress indicator; headings remain linkable. |
| End-of-post block | `post.vue` | Author card with follow/tip, "More from @author", and a "Join the conversation" CTA. |
| Inline composer | `post.vue`, `CommentForm.vue` | Reader can write a reply at the end of the article without opening a dialog; preview and Ctrl+Enter still work. |
| Comment thread collapse | `comments.vue`, `comment.vue`, `comments.js` | Each thread can collapse/expand and reports how many replies are hidden; collapse-all/expand-all keeps a long discussion manageable. |

Implementation notes:

- `src/services/bookmarks.js` is local-first and scoped per account (or
  `guest`). `BookmarkButton.vue` appears on the post hero, end-of-post block,
  feed cards, quick look and short-form surfaces. `/saved` lists, removes and
  clears the local reading list.
- `FollowButton.vue` reuses the existing `followOperation` queue path and the
  cached following list. It is on the post author card, the end-of-post block
  and the quick look. Feed cards intentionally keep the follow action in the
  quick look so a dense card grid does not turn into a row of follow buttons.
- `render.vue` now assigns heading ids and emits a heading list;
  `src/utils/postHeadings.js` owns the slug/dedupe logic. `post.vue` renders a
  collapsible TOC for posts with two or more headings and a fixed 2px reading
  progress bar.
- The end-of-post card adds the author row, follow, tip, bookmark, "Write a
  reply" (inline `CommentForm`), comments jump and "More from @author".
- `flattenDiscussion` now emits `parentKey`/`hasReplies`, and
  `discussionVisibility` hides descendants of a collapsed thread while
  reporting `hiddenReplies`. `comments.vue` adds collapse-all/expand-all and
  `comment.vue` adds the per-thread toggle and "Show N replies" summary.

Verification for Slice B:

- `bun run lint` — clean.
- `bun run build` — succeeds.
- New unit coverage: `bookmarks.spec.js`, `post-headings.spec.js`, expanded
  `comments.spec.js`.
- Targeted unit run: 126/126 passing across bookmarks, comments, share links,
  vote control, post peek, short form, post preview, posts and follow ops.
- Targeted Playwright: `post-view.spec.js` 6/6 passing serially (bookmark flow,
  `/saved`, inline composer, TOC/progress, mobile ordering); `peek`/`vote`
  regression suite 15/15 passing.
- Full unit `bun run test` — 359 files / 3,377 tests passing.
- Post-page and `/saved` axe checks pass at desktop and mobile widths.

### Slice C — "Read deeper" (P2, 1–2 weeks)

| Change | Files | Acceptance |
| --- | --- | --- |
| Reader controls | new `ReaderPreferences.vue`, `post.vue`, settings store | Font size, measure and theme persist; no layout shift; tokens respected. |
| TTS + translate | new `ListenButton.vue`, `post.vue` | Listen works in Chromium/Firefox with a stop control; translate is explicit and labelled. |
| Highlights | new `src/services/highlights.js`, `render.vue`, `/saved` | Text selection can be highlighted and reopened; no data leaves the browser. |
| Reply notifications | `comments.vue`, `post.vue`, `notifications.vue` | "Notify me" queues the existing `notify` custom_json and the inbox shows the subscription. |
| Collection/portfolio pages | `post.vue`, new collection page | Badge links resolve; collection shows ordered posts and next/previous. |
| Quote/share intents | `shareButtons.vue` | Quote on Bluesky/X/Mastodon opens the composer with the canonical URL. |

**Status: reader tools, listen, local highlights and quote/share intents are
implemented. Reply notifications and collection/portfolio pages are deferred.**

Implementation notes:

- `src/services/readerPrefs.js` stores text size, line spacing, reading width
  and speech rate in this browser. `ReaderTools.vue` maps them to CSS custom
  properties on the post body; the four-step type scale uses the existing
  `--fs-base` token.
- `ReaderTools.vue` also drives `speechSynthesis`. `src/utils/speech.js` chunks
  long posts at sentence/word boundaries so long utterances do not cut off.
  Listen has a stop control and a live status line.
- `src/services/highlights.js` stores local selections as text offsets with the
  selected text as a verification/fallback anchor. Selecting text in the body
  opens a small Highlight/Copy toolbar; highlights are re-applied after render,
  listed in Reader tools, scrollable and removable. Nothing is published.
- `shareLinks.js` adds Mastodon and `buildQuoteUrl`; the share dialog gains a
  Quote menu for X, Bluesky and Mastodon.
- Reply notifications are deferred: Banksia only uses the `notify` custom_json
  for `setLastRead`, and Hivemind does not expose a post-level reply
  subscription here. Inventing a new `custom_json` would not be visible to other
  Hive front ends, so this needs a protocol decision first.
- Collection/portfolio badges are deferred: the current metadata carries a
  boolean `collection`/`portfolio` flag, not a stable collection identifier or
  ordered collection list. Blog portfolios exist, but apex posts cannot yet
  resolve a reliable collection target without a new authoring convention.

Verification for Slice C (implemented parts):

- `bun run lint` — clean.
- `bun run test` — 364 files / 3,401 tests passing.
- `bun run build` — succeeds.
- New unit coverage: `reader-prefs.spec.js`, `highlights.spec.js`,
  `speech.spec.js`, expanded `share-links.spec.js`.
- Targeted Playwright `post-view.spec.js` — 9/9 passing, including reader type
  scale, Listen controls, text highlight add/remove and quote intents.
- Axe on the post page and `/saved` at desktop and mobile — clean.

### Explicit non-goals for this pass

- Do not add advertising, tracking pixels, or engagement-ranked feeds.
- Do not add a report/flag entry to the main post in this pass; the existing
  community report stays where it already is.
- Do not move Vault content or keys into the quick look.
- Do not invent a new chain protocol for bookmarks until local-first is proven.
- Do not replace the current vote composer; add a fast path beside it.
- Do not make comments auto-load on every post; keep the performance win and
  make the first click honest.

---

## 7. Measurement

Pick a small set before shipping, or the pass becomes opinion.

**Engagement**
- Comment rate per 1,000 post views (hero → first comment).
- Reply rate per comment (does the thread deepen?).
- Save rate per post view (new).
- Follow rate per post view (new).
- Tip rate per post view, and tip conversion from the end-of-post block.
- Share/copy rate by network.

**Reading**
- Scroll depth (25/50/75/100%) on long posts.
- Time to first comment for readers who comment.
- Return visit rate for readers who saved/followed.
- TOC/progress usage (if instrumented locally or via privacy-safe aggregate).

**Quality**
- Axe WCAG 2 A/AA at 1440, 1024, 390 and 320px.
- Keyboard-only: open post, reach comments, vote, reply, save, follow.
- LCP/INP on a long post and a quick look; bundle size delta.
- No new console errors on post, peek, blog and short-form surfaces.

**Guardrails**
- Every write goes through the queue and shows authority.
- Moderation/entitlement decisions are unchanged unless the change explicitly
  targets them.
- No private/Vault content in third-party share URLs or AI calls.

---

## 8. Questions to settle before implementation

1. **Primary goal:** reading retention, conversation, creator monetization, or
   all three? The priority order changes the first slice.
2. **Bookmarks:** local-first only, or cross-device via a namespaced
   `custom_json`? Local-first is recommended for the first pass.
3. **Vote:** is the two-step composer a deliberate safety choice, or friction we
   want to remove? If safety, make the default one-click opt-in in settings.
4. **Quick look and Vault:** should quick look support unlock, or always hand
   premium posts to the full page? Supporting it is better UX but duplicates the
   Vault state machine.
5. **Mobile action bar:** do we want a persistent vote/reply/share/save rail, or
   keep the calm, chrome-free reading surface?
6. **AI/TTS:** is this a near-term differentiator or a later accessibility
   feature? TTS via Web Speech is cheap; AI needs a privacy and cost decision.
7. **Workstream shape:** one `W181-post-view-ux` with slices A/B/C, or three
   separate workstreams? The repo's convention favours one workstream per
   coherent outcome; this is one outcome with three shippable slices.

---

## 9. Short version

Banksia already has the hardest parts: a clean content-first post page, real
on-chain context, explainable moderation, Vault, and a quick-look surface that
most Hive front ends do not have. What it lacks is the loop that turns a reader
into a participant:

**Save it. Follow the author. See the conversation. Add one line. Come back.**

The fastest wins are not new architecture. They are making the comment count
load the thread, moving comments above the sidebar on phones, adding a real post
menu (report/mute), fixing share, making quick look Vault-safe, and adding
one-click vote + save + follow. Those six changes would move the post view from
"a very good explorer page" to "a place I read and return to."
