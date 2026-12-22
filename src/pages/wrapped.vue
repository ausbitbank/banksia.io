<template>
  <q-page class="wrapped-page">
    <div class="wrapped-atmosphere" aria-hidden="true">
      <span class="wrapped-atmosphere__blob wrapped-atmosphere__blob--one"></span>
      <span class="wrapped-atmosphere__blob wrapped-atmosphere__blob--two"></span>
      <span class="wrapped-atmosphere__blob wrapped-atmosphere__blob--three"></span>
    </div>
    <div class="wrapped-shell">
      <header class="wrapped-head">
        <div class="wrapped-head__copy">
          <div class="wrapped-head__eyebrow">
            <q-icon name="auto_awesome" size="16px" aria-hidden="true" />
            Hive Wrapped {{ year }}
          </div>
          <h1 class="wrapped-head__title">@{{ username }}’s year on Hive</h1>
          <p class="wrapped-head__intro">
            A six-chapter year in review with your archetype, writing rhythm, communities,
            boosters, rewards and the posts that stood out. Computed in your browser from
            public posts and account history — no Wrapped backend, no key, nothing uploaded.
          </p>
        </div>
        <div class="wrapped-head__actions">
          <q-btn
            v-if="summary"
            flat
            no-caps
            icon="bookmark_add"
            :label="source === 'snapshot' ? 'Saved snapshot' : (snapshotSaved ? 'Snapshot saved' : 'Save snapshot')"
            :disable="source === 'snapshot' || snapshotSaved"
            @click="saveSnapshot"
          />
          <q-btn flat no-caps icon="person" label="Account" :to="'/@' + username" />
          <q-btn flat no-caps icon="edit_note" label="Compose" to="/compose" />
        </div>
      </header>

      <q-banner v-if="error" class="wrapped-error" rounded>
        <template #avatar><q-icon name="warning_amber" color="orange" aria-hidden="true" /></template>
        {{ error }}
        <template #action>
          <q-btn flat no-caps color="primary" label="Try again" @click="load(true)" />
        </template>
      </q-banner>

      <div v-if="loading" class="wrapped-loading" role="status" aria-label="Building your Wrapped">
        <q-spinner-puff size="2em" color="primary" />
        <div>
          <strong>Reading @{{ username }}’s year…</strong>
          <span>Posts, replies, rewards, votes and communities from public chain history.</span>
        </div>
      </div>

      <template v-else-if="summary">
        <q-banner class="wrapped-source-banner" rounded>
          <template #avatar>
            <q-icon :name="source === 'snapshot' ? 'inventory_2' : 'public'" color="primary" aria-hidden="true" />
          </template>
          <div class="wrapped-source-banner__copy">
            <strong>{{ source === 'snapshot' ? 'Saved snapshot' : 'Live calculation' }}</strong>
            <span>{{ sourceLabel }}</span>
            <span v-if="snapshotWarning">{{ snapshotWarning }}</span>
          </div>
          <template v-if="source === 'snapshot'" #action>
            <q-btn flat no-caps color="primary" icon="refresh" label="Refresh live" @click="loadLive" />
          </template>
        </q-banner>
        <section
          ref="deckEl"
          class="wrapped-deck"
          :class="['wrapped-deck--' + activeChapter.id, { 'is-presenting': isPresenting }]"
          aria-label="Hive Wrapped chapters"
          tabindex="-1"
        >
          <nav class="wrapped-deck__nav" aria-label="Wrapped chapters">
            <div class="wrapped-deck__dots">
              <button
                v-for="(item, index) in chapters"
                :key="item.id"
                type="button"
                class="wrapped-deck__dot"
                :class="{ 'is-active': index === chapterIndex, 'is-done': index < chapterIndex }"
                :aria-label="'Chapter ' + (index + 1) + ': ' + item.label"
                :aria-current="index === chapterIndex ? 'step' : null"
                @click="goTo(index)"
              >
                <span class="wrapped-deck__dot-mark" aria-hidden="true"></span>
                <span class="wrapped-deck__dot-label">{{ item.label }}</span>
              </button>
            </div>
            <div class="wrapped-deck__controls">
              <q-btn
                flat
                dense
                no-caps
                size="sm"
                :icon="autoplay ? 'pause' : 'play_arrow'"
                :label="autoplay ? 'Pause' : 'Play recap'"
                :aria-label="autoplay ? 'Pause recap' : 'Play recap automatically'"
                @click="toggleAutoplay"
              />
              <q-btn
                flat
                dense
                round
                size="sm"
                :icon="isPresenting ? 'fullscreen_exit' : 'fullscreen'"
                :aria-label="isPresenting ? 'Exit full screen' : 'Present full screen'"
                @click="toggleFullscreen"
              />
              <div class="wrapped-deck__count" aria-live="polite">{{ chapterIndex + 1 }} / {{ chapters.length }}</div>
            </div>
            <div class="wrapped-progress" aria-hidden="true">
              <span v-for="(item, index) in chapters" :key="item.id" class="wrapped-progress__track">
                <span class="wrapped-progress__fill" :style="{ width: progressWidth(index) }"></span>
              </span>
            </div>
          </nav>

          <transition :name="direction === 'prev' ? 'wrapped-swap-prev' : 'wrapped-swap-next'" mode="out-in">
            <section
              :key="activeChapter.id"
              class="wrapped-chapter"
              :class="'wrapped-chapter--' + activeChapter.id"
              aria-labelledby="wrapped-chapter-title"
              @touchstart.passive="onTouchStart"
              @touchend.passive="onTouchEnd"
            >
              <wrapped-confetti
                v-if="confettiKey"
                :key="confettiKey"
                :count="activeChapter.id === 'share' ? 64 : 48"
              />
              <template v-if="activeChapter.id === 'cover'">
                <div class="wrapped-cover">
                  <div class="wrapped-cover__glow" aria-hidden="true"></div>
                  <div class="wrapped-cover__copy">
                    <p class="wrapped-eyebrow">Hive Wrapped {{ summary.year }}</p>
                    <template v-if="archetype">
                      <span class="wrapped-archetype__label">Your {{ summary.year }} archetype</span>
                      <h2 id="wrapped-chapter-title" class="wrapped-archetype__title">{{ archetype.title }}</h2>
                      <p class="wrapped-archetype__tagline">{{ archetype.tagline }}</p>
                    </template>
                    <h2 v-else id="wrapped-chapter-title" class="wrapped-archetype__title">
                      {{ heroName }}’s year on Hive
                    </h2>
                    <p class="wrapped-cover__sub">{{ heroName }} · {{ summary.year }}</p>

                    <ul v-if="traitRows.length" class="wrapped-traits" aria-label="Archetype traits">
                      <li v-for="(trait, index) in traitRows" :key="trait.id" class="wrapped-trait" :style="{ '--trait-index': index }">
                        <div class="wrapped-trait__head">
                          <span>{{ trait.label }}</span>
                          <span>{{ trait.score }}%</span>
                        </div>
                        <div class="wrapped-trait__track">
                          <span class="wrapped-trait__fill" :style="{ width: trait.score + '%' }"></span>
                        </div>
                      </li>
                    </ul>

                    <p class="wrapped-cover__edition">
                      {{ summary.posts.count }} posts · {{ compact(summary.words.total) }} words ·
                      {{ compact(summary.replies.count) }} replies · {{ compact(summary.rhythm.activeDays) }} active days
                    </p>

                    <div v-if="topTags.length" class="wrapped-hero__tags" role="group" aria-label="Top tags">
                      <router-link
                        v-for="tag in topTags"
                        :key="tag.tag"
                        :to="'/trending/' + tag.tag"
                        class="wrapped-tag"
                      >
                        #{{ tag.tag }} <small>{{ tag.count }}</small>
                      </router-link>
                    </div>
                    <p v-if="!summary.hasData" class="wrapped-empty-note">
                      No public activity found for @{{ username }} in {{ summary.year }} yet.
                    </p>

                    <div class="wrapped-cover__actions">
                      <q-btn
                        unelevated
                        no-caps
                        color="primary"
                        icon-right="arrow_forward"
                        label="Start the recap"
                        @click="nextChapter"
                      />
                      <q-btn flat no-caps icon="person" label="View profile" :to="'/@' + username" />
                    </div>
                  </div>

                  <div class="wrapped-cover__numbers" role="group" aria-label="Year at a glance">
                    <article v-for="stat in heroStats" :key="stat.label" class="wrapped-mini-stat">
                      <span class="wrapped-mini-stat__label">{{ stat.label }}</span>
                      <strong class="wrapped-mini-stat__value">
                        <wrapped-count-up :value="stat.value" :formatter="stat.formatter" />
                      </strong>
                      <small v-if="stat.detail" class="wrapped-mini-stat__detail">{{ stat.detail }}</small>
                    </article>
                  </div>
                </div>
              </template>

              <template v-else-if="activeChapter.id === 'writing'">
                <header class="wrapped-chapter__head">
                  <p class="wrapped-eyebrow">Chapter 1 · Writing</p>
                  <h2 id="wrapped-chapter-title" class="wrapped-chapter__title">The words you left</h2>
                  <p class="wrapped-chapter__lead">{{ writingLead }}</p>
                </header>

                <div class="wrapped-stats">
                  <article class="wrapped-stat">
                    <span class="wrapped-stat__label">Posts</span>
                    <strong class="wrapped-stat__value">
                      <wrapped-count-up :value="summary.posts.count" :formatter="compact" />
                    </strong>
                    <small v-if="summary.posts.top" class="wrapped-stat__detail">Top: {{ summary.posts.top.title }}</small>
                  </article>
                  <article class="wrapped-stat">
                    <span class="wrapped-stat__label">Words written</span>
                    <strong class="wrapped-stat__value">
                      <wrapped-count-up :value="summary.words.total" :formatter="compact" />
                    </strong>
                    <small class="wrapped-stat__detail">
                      {{ compact(summary.words.posts) }} in posts · {{ compact(summary.words.comments) }} in comments
                    </small>
                  </article>
                  <article class="wrapped-stat">
                    <span class="wrapped-stat__label">Longest streak</span>
                    <strong class="wrapped-stat__value">
                      <wrapped-count-up :value="summary.rhythm.longestStreak.days" :formatter="formatDays" />
                    </strong>
                    <small v-if="summary.rhythm.longestStreak.days" class="wrapped-stat__detail">
                      {{ dateLabel(summary.rhythm.longestStreak.start) }} – {{ dateLabel(summary.rhythm.longestStreak.end) }}
                    </small>
                  </article>
                  <article class="wrapped-stat">
                    <span class="wrapped-stat__label">Active days</span>
                    <strong class="wrapped-stat__value">
                      <wrapped-count-up :value="summary.rhythm.activeDays" :formatter="compact" />
                    </strong>
                    <small class="wrapped-stat__detail">{{ compact(summary.rhythm.writingEvents) }} writing moments</small>
                  </article>
                  <article class="wrapped-stat">
                    <span class="wrapped-stat__label">Peak writing time</span>
                    <strong class="wrapped-stat__value">{{ peakPeriodLabel }}</strong>
                    <small class="wrapped-stat__detail">{{ peakHourLabel }}</small>
                  </article>
                  <article class="wrapped-stat">
                    <span class="wrapped-stat__label">Busiest month</span>
                    <strong class="wrapped-stat__value">{{ busiestMonthLabel }}</strong>
                    <small class="wrapped-stat__detail">{{ busiestMonthDetail }}</small>
                  </article>
                </div>

                <section class="wrapped-panel" aria-labelledby="wrapped-rhythm-title">
                  <div class="wrapped-panel__head">
                    <h3 id="wrapped-rhythm-title" class="wrapped-panel__title">Your {{ summary.year }} rhythm</h3>
                    <span class="wrapped-panel__meta">UTC · posts, comments and votes by month</span>
                  </div>
                  <wrapped-rhythm-chart :monthly="summary.rhythm.monthly" :year="summary.year" />
                </section>

                <p v-if="summary.posts.truncated || summary.historyTruncated" class="wrapped-note">
                  This is a partial read: the chain history window was capped, so some older writing may be missing.
                </p>
              </template>

              <template v-else-if="activeChapter.id === 'community'">
                <header class="wrapped-chapter__head">
                  <p class="wrapped-eyebrow">Chapter 2 · Community</p>
                  <h2 id="wrapped-chapter-title" class="wrapped-chapter__title">Who you showed up for</h2>
                  <p class="wrapped-chapter__lead">{{ communityLead }}</p>
                </header>

                <div class="wrapped-stats">
                  <article class="wrapped-stat">
                    <span class="wrapped-stat__label">Communities</span>
                    <strong class="wrapped-stat__value">
                      <wrapped-count-up :value="summary.communitiesTotal" :formatter="compact" />
                    </strong>
                    <small class="wrapped-stat__detail">{{ compact(summary.posts.count) }} posts across the year</small>
                  </article>
                  <article class="wrapped-stat">
                    <span class="wrapped-stat__label">Conversation partners</span>
                    <strong class="wrapped-stat__value">
                      <wrapped-count-up :value="summary.replies.distinctPartners" :formatter="compact" />
                    </strong>
                    <small class="wrapped-stat__detail">{{ compact(summary.replies.count) }} replies written</small>
                  </article>
                  <article class="wrapped-stat">
                    <span class="wrapped-stat__label">Comments received</span>
                    <strong class="wrapped-stat__value">
                      <wrapped-count-up :value="summary.replies.received" :formatter="compact" />
                    </strong>
                    <small v-if="summary.replies.topCommenters[0]" class="wrapped-stat__detail">
                      @{{ summary.replies.topCommenters[0].account }} led the replies
                    </small>
                  </article>
                  <article class="wrapped-stat">
                    <span class="wrapped-stat__label">Votes received</span>
                    <strong class="wrapped-stat__value">
                      <wrapped-count-up :value="summary.supporters.totalVotes" :formatter="compact" />
                    </strong>
                    <small class="wrapped-stat__detail">from {{ compact(summary.supporters.distinct) }} accounts</small>
                  </article>
                </div>

                <div class="wrapped-grid">
                  <section class="wrapped-card" aria-labelledby="wrapped-communities-title">
                    <div class="wrapped-card__eyebrow"><q-icon name="groups" size="14px" aria-hidden="true" /> Top communities</div>
                    <h3 id="wrapped-communities-title" class="wrapped-card__title">Where you posted</h3>
                    <ol v-if="summary.communities.length" class="wrapped-list">
                      <li v-for="community in summary.communities" :key="community.id">
                        <router-link :to="'/c/' + community.id" class="wrapped-list__link">
                          {{ community.title || community.id }}
                        </router-link>
                        <span>{{ community.count }} {{ community.count === 1 ? 'post' : 'posts' }}</span>
                      </li>
                    </ol>
                    <p v-else class="wrapped-card__empty">No community posts recorded this year.</p>
                  </section>

                  <section class="wrapped-card" aria-labelledby="wrapped-topics-title">
                    <div class="wrapped-card__eyebrow"><q-icon name="sell" size="14px" aria-hidden="true" /> Top tags</div>
                    <h3 id="wrapped-topics-title" class="wrapped-card__title">What you wrote about</h3>
                    <ol v-if="topTags.length" class="wrapped-list">
                      <li v-for="tag in topTags" :key="tag.tag">
                        <router-link :to="'/trending/' + tag.tag" class="wrapped-list__link">#{{ tag.tag }}</router-link>
                        <span>{{ tag.count }} {{ tag.count === 1 ? 'post' : 'posts' }}</span>
                      </li>
                    </ol>
                    <p v-else class="wrapped-card__empty">No tags to count yet.</p>
                  </section>

                  <section class="wrapped-card" aria-labelledby="wrapped-partners-title">
                    <div class="wrapped-card__eyebrow"><q-icon name="forum" size="14px" aria-hidden="true" /> Who you replied to</div>
                    <h3 id="wrapped-partners-title" class="wrapped-card__title">Your conversation partners</h3>
                    <ol v-if="summary.replies.topPartners.length" class="wrapped-list">
                      <li v-for="partner in summary.replies.topPartners" :key="partner.account">
                        <router-link :to="'/@' + partner.account" class="wrapped-list__link">@{{ partner.account }}</router-link>
                        <span>{{ partner.count }} {{ partner.count === 1 ? 'reply' : 'replies' }}</span>
                      </li>
                    </ol>
                    <p v-else class="wrapped-card__empty">No replies found this year.</p>
                  </section>

                  <section class="wrapped-card" aria-labelledby="wrapped-commenters-title">
                    <div class="wrapped-card__eyebrow"><q-icon name="chat_bubble" size="14px" aria-hidden="true" /> Who replied to you</div>
                    <h3 id="wrapped-commenters-title" class="wrapped-card__title">Your loudest corner</h3>
                    <ol v-if="summary.replies.topCommenters.length" class="wrapped-list">
                      <li v-for="commenter in summary.replies.topCommenters" :key="commenter.account">
                        <router-link :to="'/@' + commenter.account" class="wrapped-list__link">@{{ commenter.account }}</router-link>
                        <span>{{ commenter.count }} {{ commenter.count === 1 ? 'comment' : 'comments' }}</span>
                      </li>
                    </ol>
                    <p v-else class="wrapped-card__empty">No comments received this year.</p>
                  </section>

                  <section class="wrapped-card wrapped-card--wide" aria-labelledby="wrapped-boosters-title">
                    <div class="wrapped-card__eyebrow"><q-icon name="bolt" size="14px" aria-hidden="true" /> Top boosters</div>
                    <h3 id="wrapped-boosters-title" class="wrapped-card__title">Who lifted your posts</h3>
                    <ol v-if="summary.supporters.top.length" class="wrapped-list wrapped-list--split">
                      <li v-for="booster in summary.supporters.top" :key="booster.account">
                        <router-link :to="'/@' + booster.account" class="wrapped-list__link">@{{ booster.account }}</router-link>
                        <span>
                          {{ compact(booster.votes) }} {{ booster.votes === 1 ? 'vote' : 'votes' }} ·
                          est. {{ payoutLabel(booster.estimatedHbd) }}
                        </span>
                      </li>
                    </ol>
                    <p v-else class="wrapped-card__empty">No votes on your posts this year.</p>
                    <p v-if="summary.supporters.top.length" class="wrapped-card__fineprint">
                      Estimate splits the 50% curator share by positive rshares from each post's active votes.
                    </p>
                  </section>
                </div>
              </template>

              <template v-else-if="activeChapter.id === 'impact'">
                <header class="wrapped-chapter__head">
                  <p class="wrapped-eyebrow">Chapter 3 · Impact</p>
                  <h2 id="wrapped-chapter-title" class="wrapped-chapter__title">What your year was worth</h2>
                  <p class="wrapped-chapter__lead">{{ impactLead }}</p>
                </header>

                <div class="wrapped-grid">
                  <section class="wrapped-card wrapped-card--hero" aria-labelledby="wrapped-hp-title">
                    <div class="wrapped-card__eyebrow"><q-icon name="trending_up" size="14px" aria-hidden="true" /> HP grown</div>
                    <h3 id="wrapped-hp-title" class="wrapped-card__title">Your stake over the year</h3>
                    <strong class="wrapped-big-value" :class="{ 'is-negative': summary.hp.grown < 0 }">
                      <wrapped-count-up :value="summary.hp.grown" :formatter="formatHp" />
                    </strong>
                    <p v-if="hpDetail" class="wrapped-card__detail">{{ hpDetail }}</p>
                    <ul v-if="hpBreakdown.length" class="wrapped-breakdown">
                      <li v-for="row in hpBreakdown" :key="row.label">
                        <span>{{ row.label }}</span>
                        <strong>{{ row.value }}</strong>
                      </li>
                    </ul>
                    <p v-if="summary.hp.hbd || summary.hp.hive" class="wrapped-card__fineprint">
                      Liquid rewards: {{ payoutLabel(summary.hp.hbd) }} HBD + {{ compact(summary.hp.hive, 3) }} HIVE.
                    </p>
                  </section>

                  <section class="wrapped-card" aria-labelledby="wrapped-votes-title">
                    <div class="wrapped-card__eyebrow"><q-icon name="how_to_vote" size="14px" aria-hidden="true" /> Votes cast</div>
                    <h3 id="wrapped-votes-title" class="wrapped-card__title">You backed other creators</h3>
                    <template v-if="summary.votes.available">
                      <strong class="wrapped-big-value">
                        <wrapped-count-up :value="summary.votes.cast" :formatter="compact" />
                      </strong>
                      <p class="wrapped-card__detail">
                        {{ compact(summary.votes.upvotes) }} upvotes ·
                        {{ compact(summary.votes.downvotes) }} downvotes ·
                        {{ compact(summary.votes.distinctAuthors) }} authors supported
                      </p>
                      <ol v-if="summary.votes.top.length" class="wrapped-list">
                        <li v-for="row in summary.votes.top" :key="row.account">
                          <router-link :to="'/@' + row.account" class="wrapped-list__link">@{{ row.account }}</router-link>
                          <span>{{ row.count }} {{ row.count === 1 ? 'vote' : 'votes' }}</span>
                        </li>
                      </ol>
                      <p v-if="summary.votes.truncated" class="wrapped-card__fineprint">
                        Vote history was capped, so this count may be partial.
                      </p>
                    </template>
                    <p v-else class="wrapped-card__empty">
                      Vote history was unavailable for this read, so votes cast are omitted.
                    </p>
                  </section>

                  <section class="wrapped-card wrapped-card--wide" aria-labelledby="wrapped-governance-title">
                    <div class="wrapped-card__eyebrow"><q-icon name="account_balance" size="14px" aria-hidden="true" /> Governance</div>
                    <h3 id="wrapped-governance-title" class="wrapped-card__title">Your voice in Hive</h3>
                    <div class="wrapped-pair">
                      <div>
                        <span class="wrapped-stat__label">Witness votes</span>
                        <strong class="wrapped-stat__value">
                          <wrapped-count-up :value="summary.governance.witnessVotes" :formatter="compact" />
                        </strong>
                      </div>
                      <div>
                        <span class="wrapped-stat__label">Proposal votes</span>
                        <strong class="wrapped-stat__value">
                          <wrapped-count-up :value="summary.governance.proposalVotes" :formatter="compact" />
                        </strong>
                      </div>
                    </div>
                    <p v-if="!summary.governance.witnessVotes && !summary.governance.proposalVotes" class="wrapped-card__empty">
                      No witness or proposal votes recorded this year.
                    </p>
                  </section>
                </div>
              </template>

              <template v-else-if="activeChapter.id === 'moments'">
                <header class="wrapped-chapter__head">
                  <p class="wrapped-eyebrow">Chapter 4 · Moments</p>
                  <h2 id="wrapped-chapter-title" class="wrapped-chapter__title">Posts that defined the year</h2>
                  <p class="wrapped-chapter__lead">{{ momentsLead }}</p>
                </header>

                <div class="wrapped-grid">
                  <section class="wrapped-card" aria-labelledby="wrapped-discussed-title">
                    <div class="wrapped-card__eyebrow"><q-icon name="chat" size="14px" aria-hidden="true" /> Most-discussed post</div>
                    <h3 id="wrapped-discussed-title" class="wrapped-card__title">
                      <router-link v-if="discussed" :to="postLink(discussed)" class="wrapped-list__link">
                        {{ discussed.title }}
                      </router-link>
                      <span v-else>No discussion yet</span>
                    </h3>
                    <template v-if="discussed">
                      <strong class="wrapped-big-value">
                        <wrapped-count-up :value="discussed.comments" :formatter="formatReplies" />
                      </strong>
                      <p class="wrapped-card__detail">
                        {{ payoutLabel(discussed.payoutHbd) }} payout · {{ dateLabel(discussed.created) }}
                      </p>
                    </template>
                    <p v-else class="wrapped-card__detail">
                      No replies this year. The comment section is still waiting.
                    </p>
                  </section>

                  <section v-if="controversial" class="wrapped-card" aria-labelledby="wrapped-controversial-title">
                    <div class="wrapped-card__eyebrow"><q-icon name="local_fire_department" size="14px" aria-hidden="true" /> Most controversial</div>
                    <h3 id="wrapped-controversial-title" class="wrapped-card__title">
                      <router-link :to="postLink(controversial)" class="wrapped-list__link">{{ controversial.title }}</router-link>
                    </h3>
                    <p class="wrapped-card__detail">
                      {{ controversial.downvotes }} {{ controversial.downvotes === 1 ? 'downvote' : 'downvotes' }}
                      · {{ controversial.upvotes }} {{ controversial.upvotes === 1 ? 'upvote' : 'upvotes' }}
                      · {{ payoutLabel(controversial.payoutHbd) }} payout
                    </p>
                  </section>

                  <section v-if="topPost" class="wrapped-card" aria-labelledby="wrapped-top-post-title">
                    <div class="wrapped-card__eyebrow"><q-icon name="emoji_events" size="14px" aria-hidden="true" /> Top post</div>
                    <h3 id="wrapped-top-post-title" class="wrapped-card__title">
                      <router-link :to="postLink(topPost)" class="wrapped-list__link">{{ topPost.title }}</router-link>
                    </h3>
                    <p class="wrapped-card__detail">
                      {{ payoutLabel(topPost.payoutHbd) }} payout ·
                      {{ topPost.comments }} {{ topPost.comments === 1 ? 'comment' : 'comments' }} ·
                      {{ dateLabel(topPost.created) }}
                    </p>
                  </section>

                  <section class="wrapped-card" aria-labelledby="wrapped-first-title">
                    <div class="wrapped-card__eyebrow"><q-icon name="first_page" size="14px" aria-hidden="true" /> First post</div>
                    <h3 id="wrapped-first-title" class="wrapped-card__title">
                      <router-link v-if="summary.posts.first" :to="postLink(summary.posts.first)" class="wrapped-list__link">
                        {{ summary.posts.first.title }}
                      </router-link>
                      <span v-else>No post yet</span>
                    </h3>
                    <p class="wrapped-card__detail">
                      {{ summary.posts.first ? dateLabel(summary.posts.first.created) : 'Your first post of the year will appear here.' }}
                    </p>
                  </section>

                  <section class="wrapped-card" aria-labelledby="wrapped-last-title">
                    <div class="wrapped-card__eyebrow"><q-icon name="last_page" size="14px" aria-hidden="true" /> Last post</div>
                    <h3 id="wrapped-last-title" class="wrapped-card__title">
                      <router-link v-if="summary.posts.last" :to="postLink(summary.posts.last)" class="wrapped-list__link">
                        {{ summary.posts.last.title }}
                      </router-link>
                      <span v-else>No post yet</span>
                    </h3>
                    <p class="wrapped-card__detail">
                      {{ summary.posts.last ? dateLabel(summary.posts.last.created) : 'Your last post of the year will appear here.' }}
                    </p>
                  </section>
                </div>
              </template>

              <template v-else-if="activeChapter.id === 'share'">
                <header class="wrapped-chapter__head">
                  <p class="wrapped-eyebrow">Chapter 5 · Share</p>
                  <h2 id="wrapped-chapter-title" class="wrapped-chapter__title">Share your year</h2>
                  <p class="wrapped-chapter__lead">
                    A 1200×630 card plus a 9:16 story version with your archetype, top community,
                    top booster and monthly rhythm, ready for Hive, X, Warpcast or anywhere else.
                  </p>
                </header>

                <div class="wrapped-share">
                  <div class="wrapped-share__canvas">
                    <canvas
                      ref="canvas"
                      :width="model ? model.width : 1200"
                      :height="model ? model.height : 630"
                      role="img"
                      :aria-label="canvasLabel"
                      @vue:mounted="renderCard"
                    ></canvas>
                  </div>
                  <aside class="wrapped-share__panel">
                    <h3 class="wrapped-panel__title">Take it with you</h3>
                    <p class="wrapped-card__detail">{{ shareText }}</p>
                    <share-card-actions
                      v-if="model"
                      :filename="filename"
                      :title="shareTitle"
                      :text="shareText"
                      :url="shareUrl"
                      :get-blob="getBlob"
                      :get-story-blob="getStoryBlob"
                      :story-filename="storyFilename"
                    />
                    <q-btn flat no-caps icon="arrow_back" label="Back to cover" @click="goTo(0)" />
                  </aside>
                </div>

                <p class="wrapped-note">
                  {{ summary.posts.count }} posts counted in {{ summary.year }}.
                  <template v-if="summary.posts.truncated || summary.historyTruncated || summary.votes.truncated">
                    This is a partial read: the chain history window was capped, so some older activity may be missing.
                  </template>
                  <template v-else>
                    Computed locally from public chain data. Nothing was uploaded.
                  </template>
                </p>
              </template>
            </section>
          </transition>

          <footer class="wrapped-deck__footer">
            <q-btn
              flat
              no-caps
              icon="arrow_back"
              label="Previous"
              :disable="chapterIndex === 0"
              @click="prevChapter"
            />
            <span class="wrapped-deck__hint">← → chapters · Space plays · F presents · swipe on touch</span>
            <q-btn
              v-if="chapterIndex < chapters.length - 1"
              unelevated
              no-caps
              color="primary"
              icon-right="arrow_forward"
              :label="nextChapterLabel ? 'Next: ' + nextChapterLabel : 'Next chapter'"
              @click="nextChapter"
            />
            <q-btn
              v-else
              unelevated
              no-caps
              color="primary"
              icon="restart_alt"
              label="Back to cover"
              @click="goTo(0)"
            />
          </footer>
        </section>
        <wrapped-archive-panel
          ref="archivePanel"
          class="wrapped-archive-block"
          :account="username"
          :year="summary.year"
        />
      </template>
    </div>
  </q-page>
</template>

<script>
import dayjs from 'src/utils/dayjs'
import { BASE_URL, setPageMeta } from 'src/utils/pageMeta'
import { fetchWrappedSummary, normalizeWrappedYear, wrappedSeasonYear } from 'src/services/wrapped'
import {
  buildWrappedCardModel,
  drawWrappedCard,
  renderWrappedCardBlob,
  renderWrappedStoryBlob
} from 'src/services/wrappedCard'
import { loadWrappedSnapshot, saveWrappedSnapshot, snapshotSourceLabel } from 'src/services/wrappedArchive'
import ShareCardActions from 'components/share/ShareCardActions.vue'
import WrappedArchivePanel from 'components/wrapped/WrappedArchivePanel.vue'
import WrappedConfetti from 'components/wrapped/WrappedConfetti.vue'
import WrappedCountUp from 'components/wrapped/WrappedCountUp.vue'
import WrappedRhythmChart from 'components/wrapped/WrappedRhythmChart.vue'

const CHAPTERS = Object.freeze([
  { id: 'cover', label: 'Cover' },
  { id: 'writing', label: 'Writing' },
  { id: 'community', label: 'Community' },
  { id: 'impact', label: 'Impact' },
  { id: 'moments', label: 'Moments' },
  { id: 'share', label: 'Share' }
])

function compact (value, digits = 0) {
  const number = Number(value)
  if (!Number.isFinite(number)) return '0'
  return number.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  })
}

function signedHp (value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  const sign = number > 0 ? '+' : ''
  return sign + number.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: Math.abs(number) >= 100 ? 0 : 1
  }) + ' HP'
}

function signedAmount (value, suffix = '') {
  const number = Number(value)
  if (!Number.isFinite(number) || number === 0) return '0' + suffix
  const sign = number > 0 ? '+' : ''
  const digits = Math.abs(number) >= 100 ? 0 : 1
  return sign + number.toLocaleString('en-US', { maximumFractionDigits: digits }) + suffix
}

export default {
  name: 'WrappedPage',
  components: { ShareCardActions, WrappedArchivePanel, WrappedConfetti, WrappedCountUp, WrappedRhythmChart },
  data () {
    return {
      username: String(this.$route.params.username || '').trim().replace(/^@+/, '').toLowerCase(),
      year: this.$route.params.year ? normalizeWrappedYear(this.$route.params.year) : wrappedSeasonYear(),
      account: null,
      summary: null,
      model: null,
      source: 'live',
      snapshot: null,
      snapshotSaved: false,
      snapshotWarning: '',
      loading: false,
      error: '',
      requestToken: 0,
      chapters: CHAPTERS,
      chapterIndex: 0,
      direction: 'next',
      autoplay: false,
      autoplayProgress: 0,
      autoplayMs: 9000,
      autoplayTimer: null,
      confettiKey: 0,
      confettiTimer: null,
      celebrated: [],
      nativeFullscreen: false,
      fallbackPresenting: false,
      touchStartX: null,
      touchStartY: null,
      touchStartAt: 0
    }
  },
  computed: {
    activeChapter () {
      return this.chapters[this.chapterIndex] || this.chapters[0]
    },
    sourceLabel () {
      if (!this.summary) return ''
      if (this.source === 'snapshot' && this.snapshot) {
        const saved = this.snapshot.savedAt ? ' · saved ' + this.dateLabel(this.snapshot.savedAt) : ''
        return snapshotSourceLabel(this.snapshot) + saved
      }
      if (this.summary.votes && this.summary.votes.available === false) {
        return 'Live read · partial read (votes unavailable)'
      }
      const labels = []
      if (this.summary.posts && this.summary.posts.truncated) labels.push('posts')
      if (this.summary.historyTruncated) labels.push('history')
      if (this.summary.votes && this.summary.votes.truncated) labels.push('votes')
      if (labels.length) return 'Live read · partial read (' + labels.join(', ') + ' capped)'
      return 'Live read · full available window'
    },
    isPresenting () {
      return this.nativeFullscreen || this.fallbackPresenting
    },
    nextChapterLabel () {
      const next = this.chapters[this.chapterIndex + 1]
      return next ? next.label : ''
    },
    topTags () {
      return Array.isArray(this.summary?.tags) ? this.summary.tags : []
    },
    heroName () {
      return this.summary?.author ? '@' + this.summary.author : '@' + this.username
    },
    archetype () {
      return this.summary?.archetype || null
    },
    traitRows () {
      return Array.isArray(this.archetype?.traits) ? this.archetype.traits : []
    },
    heroStats () {
      if (!this.summary) return []
      const summary = this.summary
      const stats = [
        { label: 'Posts', value: summary.posts.count, formatter: this.compact, detail: summary.posts.top ? summary.posts.top.title : '' },
        { label: 'Words', value: summary.words.total, formatter: this.compact, detail: compact(summary.words.averagePerPost) + ' per post' },
        { label: 'Replies', value: summary.replies.count, formatter: this.compact, detail: compact(summary.replies.received) + ' received' },
        { label: 'Active days', value: summary.rhythm.activeDays, formatter: this.compact, detail: summary.rhythm.peakPeriod ? summary.rhythm.peakPeriod.label : '' },
        { label: 'Communities', value: summary.communitiesTotal, formatter: this.compact, detail: compact(summary.supporters.distinct) + ' boosters' },
        { label: 'HP grown', value: summary.hp.grown, formatter: this.formatHp, detail: summary.votes.available ? compact(summary.votes.cast) + ' votes cast' : '' }
      ]
      return stats
    },
    writingLead () {
      if (!this.summary) return ''
      const comments = this.summary.words.comments
      const posts = this.summary.words.posts
      const bits = []
      if (this.summary.words.total) bits.push(`You wrote ${compact(this.summary.words.total)} words this year`)
      bits.push(`${compact(posts)} in posts`, `${compact(comments)} in comments`)
      if (this.summary.rhythm.longestStreak.days > 1) {
        bits.push(`with a ${this.summary.rhythm.longestStreak.days}-day streak`)
      }
      return bits.join(' · ') + '.'
    },
    communityLead () {
      if (!this.summary) return ''
      const summary = this.summary
      const clauses = []
      if (summary.communitiesTotal) clauses.push(`posted in ${summary.communitiesTotal} ${summary.communitiesTotal === 1 ? 'community' : 'communities'}`)
      if (summary.replies.top) clauses.push(`replied to @${summary.replies.top.account} most`)
      if (summary.supporters.top[0]) clauses.push(`were boosted most by @${summary.supporters.top[0].account}`)
      if (!clauses.length) return 'Your community footprint for the year.'
      const joined = clauses.length > 1
        ? clauses.slice(0, -1).join(', ') + ' and ' + clauses[clauses.length - 1]
        : clauses[0]
      return 'You ' + joined + '.'
    },
    impactLead () {
      if (!this.summary) return ''
      const summary = this.summary
      const bits = []
      if (summary.hp.grown) bits.push(`${signedHp(summary.hp.grown)} from rewards and power activity`)
      if (summary.votes.available && summary.votes.cast) bits.push(`${compact(summary.votes.cast)} votes cast for other creators`)
      if (summary.governance.witnessVotes || summary.governance.proposalVotes) {
        bits.push(`${compact(summary.governance.witnessVotes + summary.governance.proposalVotes)} governance votes`)
      }
      return bits.length ? bits.join(' · ') + '.' : 'Rewards, votes and governance for the year.'
    },
    momentsLead () {
      if (!this.summary) return ''
      const bits = []
      if (this.summary.posts.count) bits.push(`${compact(this.summary.posts.count)} posts from ${this.dateLabel(this.summary.posts.first?.created)} to ${this.dateLabel(this.summary.posts.last?.created)}`)
      if (this.summary.discussed) bits.push(`${this.summary.discussed.comments} replies on your most-discussed post`)
      return bits.length ? bits.join(' · ') + '.' : 'The posts that stood out this year.'
    },
    discussed () {
      return this.summary?.discussed || null
    },
    topPost () {
      return this.summary?.posts?.top || null
    },
    discussedLabel () {
      const comments = this.discussed?.comments || 0
      return comments ? comments + (comments === 1 ? ' reply' : ' replies') : 'No replies yet'
    },
    hpGrownLabel () {
      return signedHp(this.summary?.hp?.grown || 0)
    },
    hpDetail () {
      const hp = this.summary?.hp || {}
      return [
        hp.rewards ? compact(hp.rewards, 1) + ' HP rewards' : '',
        hp.poweredUp ? compact(hp.poweredUp, 1) + ' HP powered up' : '',
        hp.poweredDown ? compact(hp.poweredDown, 1) + ' HP powered down' : ''
      ].filter(Boolean).join(' · ')
    },
    hpBreakdown () {
      const hp = this.summary?.hp || {}
      const rows = [
        { label: 'Author rewards', value: hp.author },
        { label: 'Curation rewards', value: hp.curation },
        { label: 'Benefactor rewards', value: hp.benefactor },
        { label: 'Powered up', value: hp.poweredUp },
        { label: 'Powered down', value: hp.poweredDown }
      ].filter(row => Number(row.value) > 0)
      return rows.map(row => ({
        label: row.label,
        value: signedAmount(row.value, ' HP')
      }))
    },
    streakLabel () {
      const days = Number(this.summary?.rhythm?.longestStreak?.days) || 0
      return days ? days + (days === 1 ? ' day' : ' days') : '—'
    },
    peakPeriodLabel () {
      const period = this.summary?.rhythm?.peakPeriod
      return period ? period.label : '—'
    },
    peakHourLabel () {
      const peak = this.summary?.rhythm?.peakHour
      if (!peak) return ''
      const hour = String(peak.hour).padStart(2, '0') + ':00 UTC'
      return `${peak.count} ${peak.count === 1 ? 'entry' : 'entries'} around ${hour}`
    },
    busiestMonthLabel () {
      const month = this.summary?.rhythm?.busiestMonth
      return month ? month.label : '—'
    },
    busiestMonthDetail () {
      const month = this.summary?.rhythm?.busiestMonth
      if (!month) return ''
      return `${month.posts} posts · ${month.comments} comments`
    },
    controversial () {
      return this.summary?.controversial || null
    },
    shareTitle () {
      return '@' + this.username + ' — Hive Wrapped ' + this.year
    },
    shareText () {
      if (!this.summary) return ''
      const bits = []
      if (this.archetype?.title) bits.push(this.archetype.title)
      bits.push(this.summary.posts.count + ' posts')
      if (this.summary.words.total) bits.push(compact(this.summary.words.total) + ' words')
      if (this.summary.rhythm.activeDays) bits.push(this.summary.rhythm.activeDays + ' active days')
      if (this.summary.hp.grown) bits.push(this.hpGrownLabel + ' grown')
      return 'My ' + this.year + ' on Hive: ' + bits.join(' · ') + '.'
    },
    shareUrl () {
      return BASE_URL + '/@' + this.username + '/wrapped/' + this.year
    },
    filename () {
      return 'banksia-wrapped-' + this.username + '-' + this.year + '.png'
    },
    storyFilename () {
      return 'banksia-wrapped-story-' + this.username + '-' + this.year + '.png'
    },
    canvasLabel () {
      if (!this.summary) return 'Hive Wrapped card'
      return 'Hive Wrapped ' + this.year + ' for @' + this.summary.author +
        (this.archetype ? ', ' + this.archetype.title : '') +
        ': ' + this.summary.posts.count + ' posts, ' + this.discussedLabel + ' on the most-discussed post, ' +
        this.hpGrownLabel + ' grown.'
    }
  },
  watch: {
    '$route.params.username' () {
      this.load()
    },
    '$route.params.year' () {
      this.load()
    },
    '$route.query.chapter' (chapter) {
      if (this.loading || !this.summary) return
      const index = this.chapterIndexForValue(chapter)
      if (index >= 0 && index !== this.chapterIndex) this.goTo(index, { syncUrl: false })
    },
    '$route.query.snapshot' () {
      this.load()
    },
    chapterIndex () {
      if (this.activeChapter.id === 'share') {
        this.$nextTick(() => this.renderCard())
      }
    }
  },
  mounted () {
    window.addEventListener('keydown', this.onKeydown)
    document.addEventListener('fullscreenchange', this.syncFullscreen)
  },
  created () {
    this.load()
  },
  beforeUnmount () {
    this.requestToken += 1
    this.stopAutoplay()
    if (this.confettiTimer) {
      window.clearTimeout(this.confettiTimer)
      this.confettiTimer = null
    }
    window.removeEventListener('keydown', this.onKeydown)
    document.removeEventListener('fullscreenchange', this.syncFullscreen)
    if (document.fullscreenElement && document.fullscreenElement === this.$refs.deckEl) {
      document.exitFullscreen().catch(() => {})
    }
  },
  methods: {
    compact,
    formatHp (value) {
      return signedHp(value)
    },
    formatDays (value) {
      const days = Math.round(Number(value) || 0)
      return days ? days + (days === 1 ? ' day' : ' days') : '—'
    },
    formatReplies (value) {
      const count = Math.round(Number(value) || 0)
      return count ? count + (count === 1 ? ' reply' : ' replies') : 'No replies yet'
    },
    async load (force = false, options = {}) {
      const { ignoreSnapshot = false } = options || {}
      const name = String(this.$route.params.username || this.username || '').trim().replace(/^@+/, '').toLowerCase()
      const year = this.$route.params.year
        ? normalizeWrappedYear(this.$route.params.year)
        : (this.year || wrappedSeasonYear())
      if (!name) {
        this.error = 'A Hive account is required.'
        return
      }
      this.username = name
      this.year = year
      const token = ++this.requestToken
      this.stopAutoplay()
      this.loading = true
      this.error = ''
      this.source = 'live'
      this.snapshot = null
      this.snapshotSaved = false
      this.snapshotWarning = ''
      this.chapterIndex = 0
      this.direction = 'next'
      this.celebrated = []
      this.confettiKey = 0
      if (this.confettiTimer) {
        window.clearTimeout(this.confettiTimer)
        this.confettiTimer = null
      }
      if (!ignoreSnapshot && Boolean(this.$route.query.snapshot)) {
        const saved = loadWrappedSnapshot(undefined, name, year)
        if (token !== this.requestToken) return
        if (saved.ok) {
          this.applySnapshot(saved.snapshot, saved.warning || '')
          this.loading = false
          await this.$nextTick()
          this.renderCard()
          return
        }
        this.snapshotWarning = saved.warning || saved.error || 'No saved snapshot was found for this year.'
      }
      try {
        const result = await fetchWrappedSummary(name, year, { force })
        if (token !== this.requestToken) return
        this.source = 'live'
        this.snapshot = null
        this.account = result.account
        this.summary = result.summary
        this.model = buildWrappedCardModel({ account: result.account, summary: result.summary })
        const urlChapter = this.chapterIndexForValue(this.$route.query.chapter)
        if (urlChapter >= 0) this.chapterIndex = urlChapter
        this.loading = false
        this.updateMeta()
        await this.$nextTick()
        this.renderCard()
        this.maybeCelebrate()
      } catch (error) {
        if (token !== this.requestToken) return
        const saved = loadWrappedSnapshot(undefined, name, year)
        if (saved.ok) {
          const note = 'Live data could not be loaded, so this saved snapshot is shown.' +
            (this.snapshotWarning ? ' ' + this.snapshotWarning : '')
          this.applySnapshot(saved.snapshot, note)
          this.loading = false
          await this.$nextTick()
          this.renderCard()
          return
        }
        this.error = error?.message || 'Could not build this Wrapped page.'
      } finally {
        if (token === this.requestToken) this.loading = false
      }
    },
    applySnapshot (snapshot, note = '') {
      this.source = 'snapshot'
      this.snapshot = snapshot
      this.snapshotWarning = note || ''
      this.account = null
      this.summary = snapshot.summary
      this.model = buildWrappedCardModel({ account: null, summary: snapshot.summary })
      const urlChapter = this.chapterIndexForValue(this.$route.query.chapter)
      if (urlChapter >= 0) this.chapterIndex = urlChapter
      this.updateMeta()
    },
    loadLive () {
      this.load(true, { ignoreSnapshot: true })
    },
    async saveSnapshot () {
      if (!this.summary || this.source === 'snapshot') return
      const result = saveWrappedSnapshot(undefined, this.summary, { year: this.summary.year })
      if (!result.ok) {
        this.snapshotWarning = result.error || 'Could not save this snapshot locally.'
        if (this.$q && typeof this.$q.notify === 'function') {
          this.$q.notify({ message: this.snapshotWarning, color: 'negative' })
        }
        return
      }
      this.snapshotSaved = true
      this.snapshotWarning = ''
      const message = 'Saved @' + this.username + ' ' + this.summary.year + ' snapshot on this device.'
      if (this.$q && typeof this.$q.notify === 'function') {
        this.$q.notify({ message, color: 'positive' })
      }
      await this.$nextTick()
      const panel = this.$refs.archivePanel
      if (panel && typeof panel.load === 'function') panel.load()
    },
    renderCard () {
      const canvas = this.$refs.canvas
      if (!canvas || !this.model) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      drawWrappedCard(ctx, this.model)
    },
    getBlob () {
      if (!this.model) return Promise.reject(new Error('The Wrapped card is not ready yet.'))
      return renderWrappedCardBlob(this.model)
    },
    getStoryBlob () {
      if (!this.model) return Promise.reject(new Error('The Wrapped story card is not ready yet.'))
      return renderWrappedStoryBlob(this.model)
    },
    chapterIndexForValue (value) {
      const id = String(value || '').trim().toLowerCase()
      if (!id) return -1
      return this.chapters.findIndex(item => item.id === id)
    },
    progressWidth (index) {
      if (index < this.chapterIndex) return '100%'
      if (index > this.chapterIndex) return '0%'
      return this.autoplay ? Math.round(this.autoplayProgress * 100) + '%' : '100%'
    },
    maybeCelebrate () {
      if (!this.summary) return
      const id = this.activeChapter.id
      if (id !== 'cover' && id !== 'share') return
      if (this.celebrated.includes(id)) return
      this.celebrated.push(id)
      if (this.confettiTimer) {
        window.clearTimeout(this.confettiTimer)
        this.confettiTimer = null
      }
      this.confettiKey += 1
      this.confettiTimer = window.setTimeout(() => {
        this.confettiKey = 0
        this.confettiTimer = null
      }, 3200)
    },
    clearAutoplayTimer () {
      if (this.autoplayTimer) {
        window.clearInterval(this.autoplayTimer)
        this.autoplayTimer = null
      }
    },
    scheduleAutoplay () {
      this.clearAutoplayTimer()
      if (!this.autoplay) return
      this.autoplayProgress = 0
      this.autoplayTimer = window.setInterval(() => {
        if (!this.autoplay) return
        this.autoplayProgress = Math.min(1, this.autoplayProgress + 120 / this.autoplayMs)
        if (this.autoplayProgress >= 1) {
          if (this.chapterIndex < this.chapters.length - 1) this.nextChapter()
          else {
            this.stopAutoplay()
            this.autoplayProgress = 1
          }
        }
      }, 120)
    },
    stopAutoplay () {
      this.autoplay = false
      this.autoplayProgress = 0
      this.clearAutoplayTimer()
    },
    toggleAutoplay () {
      if (this.autoplay) {
        this.stopAutoplay()
        return
      }
      if (this.chapterIndex === this.chapters.length - 1) this.goTo(0)
      this.autoplay = true
      this.scheduleAutoplay()
    },
    async toggleFullscreen () {
      const deck = this.$refs.deckEl
      if (!deck) return
      try {
        if (document.fullscreenElement) {
          await document.exitFullscreen()
          return
        }
        if (typeof deck.requestFullscreen === 'function') {
          await deck.requestFullscreen()
          return
        }
      } catch {
        // Fullscreen can be blocked by browser policy; fall back to in-page presenting.
      }
      this.fallbackPresenting = !this.fallbackPresenting
    },
    syncFullscreen () {
      this.nativeFullscreen = Boolean(document.fullscreenElement && document.fullscreenElement === this.$refs.deckEl)
    },
    async updateUrl () {
      if (!this.$router) return
      const current = String(this.$route.query.chapter || '')
      const next = this.activeChapter.id === 'cover' ? '' : this.activeChapter.id
      if (current === next) return
      const query = { ...this.$route.query }
      if (next) query.chapter = next
      else delete query.chapter
      try {
        await this.$router.replace({ query })
      } catch {
        // Ignore navigation failures in restricted embedding contexts.
      }
    },
    goTo (index, options = {}) {
      const next = Math.max(0, Math.min(this.chapters.length - 1, Number(index) || 0))
      if (next === this.chapterIndex) return
      this.direction = next < this.chapterIndex ? 'prev' : 'next'
      this.chapterIndex = next
      this.autoplayProgress = 0
      if (this.autoplay) this.scheduleAutoplay()
      if (options.syncUrl !== false) this.updateUrl()
      this.maybeCelebrate()
    },
    nextChapter () {
      this.goTo(this.chapterIndex + 1)
    },
    prevChapter () {
      this.goTo(this.chapterIndex - 1)
    },
    onTouchStart (event) {
      const touch = event.changedTouches?.[0] || event.touches?.[0]
      if (!touch) return
      this.touchStartX = touch.clientX
      this.touchStartY = touch.clientY
      this.touchStartAt = Date.now()
    },
    onTouchEnd (event) {
      if (this.touchStartX == null) return
      const touch = event.changedTouches?.[0] || event.touches?.[0]
      if (!touch) return
      const dx = touch.clientX - this.touchStartX
      const dy = touch.clientY - this.touchStartY
      const elapsed = Date.now() - this.touchStartAt
      this.touchStartX = null
      this.touchStartY = null
      if (!this.summary || elapsed > 900 || Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.4) return
      if (dx < 0) this.nextChapter()
      else this.prevChapter()
    },
    onKeydown (event) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
      const target = event.target
      const tag = target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return
      if (!this.summary) return
      const onControl = tag === 'BUTTON' || tag === 'A'
      if (event.key === 'ArrowRight') {
        if (this.chapterIndex < this.chapters.length - 1) {
          event.preventDefault()
          this.nextChapter()
        }
      } else if (event.key === 'ArrowLeft') {
        if (this.chapterIndex > 0) {
          event.preventDefault()
          this.prevChapter()
        }
      } else if (event.key === 'Home') {
        event.preventDefault()
        this.goTo(0)
      } else if (event.key === 'End') {
        event.preventDefault()
        this.goTo(this.chapters.length - 1)
      } else if (event.key === ' ' || event.key === 'Spacebar') {
        if (onControl) return
        event.preventDefault()
        this.toggleAutoplay()
      } else if (event.key === 'f' || event.key === 'F') {
        event.preventDefault()
        this.toggleFullscreen()
      } else if (event.key === 'Escape' && this.fallbackPresenting) {
        this.fallbackPresenting = false
      }
    },
    updateMeta () {
      const summary = this.summary
      if (!summary) return
      const description = [
        summary.archetype ? summary.archetype.title : '',
        summary.posts.count + ' posts in ' + summary.year,
        summary.words.total ? compact(summary.words.total) + ' words' : '',
        summary.rhythm.activeDays ? summary.rhythm.activeDays + ' active days' : '',
        summary.hp.grown ? signedHp(summary.hp.grown) + ' grown' : ''
      ].filter(Boolean).join(' · ')
      setPageMeta({
        title: '@' + this.username + ' — Hive Wrapped ' + summary.year,
        description: description + '. A year in review computed in the browser from public Hive data.',
        image: '/statics/og-wrapped-2026.png',
        url: '/@' + this.username + '/wrapped/' + summary.year,
        type: 'article'
      })
    },
    postLink (post) {
      return post?.author && post?.permlink ? '/@' + post.author + '/' + post.permlink : '/'
    },
    dateLabel (value) {
      if (!value) return ''
      const parsed = dayjs(value)
      return parsed.isValid() ? parsed.format('MMM D, YYYY') : ''
    },
    payoutLabel (value) {
      const number = Number(value)
      return Number.isFinite(number) && number > 0 ? number.toFixed(2) + ' HBD' : '0 HBD'
    }
  }
}
</script>

<style scoped>
.wrapped-page {
  position: relative;
  overflow-x: clip;
  padding-bottom: var(--space-6);
}

.wrapped-atmosphere {
  position: absolute;
  inset: 0 0 auto;
  z-index: 0;
  height: 720px;
  overflow: hidden;
  pointer-events: none;
}

.wrapped-atmosphere__blob {
  position: absolute;
  border-radius: 50%;
  filter: blur(12px);
  opacity: 0.42;
  will-change: transform;
  animation: wrapped-drift 18s ease-in-out infinite alternate;
}

.wrapped-atmosphere__blob--one {
  top: -200px;
  right: -100px;
  width: 480px;
  height: 480px;
  background: radial-gradient(circle at 35% 35%, color-mix(in srgb, var(--c-primary) 44%, transparent), transparent 68%);
}

.wrapped-atmosphere__blob--two {
  top: 140px;
  left: -150px;
  width: 400px;
  height: 400px;
  background: radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--c-secondary) 30%, transparent), transparent 68%);
  animation-duration: 21s;
  animation-delay: -5s;
}

.wrapped-atmosphere__blob--three {
  top: 360px;
  right: 18%;
  width: 340px;
  height: 340px;
  background: radial-gradient(circle at 50% 50%, color-mix(in srgb, var(--c-warning) 22%, transparent), transparent 68%);
  animation-duration: 24s;
  animation-delay: -9s;
}

.wrapped-shell {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 1180px;
  margin: 0 auto;
  padding: var(--space-5) var(--space-4) var(--space-6);
}

.wrapped-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
  margin-bottom: var(--space-4);
}

.wrapped-source-banner {
  margin-bottom: var(--space-4);
  border: 1px solid var(--border-subtle);
  background: var(--c-surface);
  color: var(--c-text);
}

.wrapped-source-banner__copy {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.25rem 0.6rem;
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.wrapped-source-banner__copy strong {
  font-size: var(--fs-sm);
}

.wrapped-source-banner__copy span {
  color: var(--c-text-subtle);
}

.wrapped-archive-block {
  margin-top: var(--space-5);
}

.wrapped-head__copy {
  min-width: 0;
}

.wrapped-head__eyebrow,
.wrapped-eyebrow {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.09em;
  text-transform: uppercase;
}

.wrapped-head__title {
  margin: 0.3rem 0 0.35rem;
  font-size: clamp(1.6rem, 3.4vw, 2.4rem);
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -0.02em;
  text-wrap: balance;
}

.wrapped-head__intro {
  max-width: 76ch;
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.55;
  text-wrap: pretty;
}

.wrapped-head__actions {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.wrapped-error {
  margin-bottom: var(--space-4);
  border: 1px solid color-mix(in srgb, var(--c-negative) 40%, var(--c-border));
}

.wrapped-loading {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-5);
  border: 1px dashed var(--c-border);
  border-radius: var(--radius-card);
  color: var(--c-text-muted);
}

.wrapped-loading strong {
  display: block;
  color: var(--c-text);
}

.wrapped-loading span {
  display: block;
  margin-top: 0.15rem;
  font-size: var(--fs-xs);
}

.wrapped-deck {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.wrapped-deck:focus {
  outline: none;
}

.wrapped-deck__nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2) var(--space-3);
  flex-wrap: wrap;
  padding: 0.6rem var(--space-3) 0.55rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--c-surface) 80%, transparent);
  backdrop-filter: blur(10px);
}

.wrapped-deck__controls {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  margin-left: auto;
}

.wrapped-deck__controls .q-btn {
  color: var(--c-text-muted);
  transition: color 140ms ease-out, scale 120ms ease-out;
}

.wrapped-deck__controls .q-btn:hover {
  color: var(--c-text);
}

.wrapped-deck__controls .q-btn:active {
  scale: 0.94;
}

.wrapped-progress {
  display: flex;
  flex-basis: 100%;
  gap: 4px;
}

.wrapped-progress__track {
  flex: 1;
  height: 3px;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: var(--c-surface-1);
}

.wrapped-progress__fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--chapter-accent, var(--c-primary)), var(--chapter-accent-2, var(--c-link)));
  transition: width 160ms linear;
}

.wrapped-deck__dots {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex-wrap: wrap;
}

.wrapped-deck__dot {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.35rem 0.65rem;
  border: 1px solid transparent;
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--c-text-subtle);
  font: inherit;
  font-size: var(--fs-xs);
  font-weight: 600;
  cursor: pointer;
  transition: color 140ms ease-out, background-color 140ms ease-out, border-color 140ms ease-out, scale 120ms ease-out;
}

.wrapped-deck__dot:hover {
  color: var(--c-text);
  background: var(--c-surface-1);
}

.wrapped-deck__dot:active {
  scale: 0.96;
}

.wrapped-deck__dot:focus-visible {
  outline: 2px solid var(--c-focus);
  outline-offset: 2px;
}

.wrapped-deck__dot-mark {
  width: 0.55rem;
  height: 0.55rem;
  border-radius: 50%;
  background: var(--c-border);
  transition: background-color 160ms ease, transform 160ms ease;
}

.wrapped-deck__dot.is-done .wrapped-deck__dot-mark {
  background: var(--c-link);
}

.wrapped-deck__dot.is-active {
  color: var(--c-text);
  background: var(--c-surface-1);
  border-color: color-mix(in srgb, var(--c-primary) 45%, transparent);
}

.wrapped-deck__dot.is-active .wrapped-deck__dot-mark {
  background: var(--c-primary-soft);
  transform: scale(1.25);
}

.wrapped-deck__count {
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

.wrapped-chapter {
  --chapter-accent: var(--c-primary);
  --chapter-accent-2: var(--c-link);
  position: relative;
  min-height: 480px;
  padding: var(--space-4);
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--chapter-accent) 28%, var(--c-border-subtle));
  border-radius: var(--radius-card);
  background:
    radial-gradient(120% 120% at 100% 0%, color-mix(in srgb, var(--chapter-accent) 14%, transparent), transparent 55%),
    radial-gradient(90% 90% at 0% 100%, color-mix(in srgb, var(--chapter-accent-2) 8%, transparent), transparent 60%),
    var(--c-surface-2);
  transition: border-color 240ms ease-out;
}

.wrapped-chapter--cover {
  --chapter-accent: var(--c-primary);
  --chapter-accent-2: var(--c-secondary);
}

.wrapped-chapter--writing {
  --chapter-accent: var(--c-link);
  --chapter-accent-2: var(--c-primary);
}

.wrapped-chapter--community {
  --chapter-accent: var(--c-positive);
  --chapter-accent-2: var(--c-link);
}

.wrapped-chapter--impact {
  --chapter-accent: var(--c-warning);
  --chapter-accent-2: var(--c-primary);
}

.wrapped-chapter--moments {
  --chapter-accent: var(--c-secondary);
  --chapter-accent-2: var(--c-warning);
}

.wrapped-chapter--share {
  --chapter-accent: var(--c-primary-soft);
  --chapter-accent-2: var(--c-warning);
}

.wrapped-swap-next-enter-active,
.wrapped-swap-next-leave-active,
.wrapped-swap-prev-enter-active,
.wrapped-swap-prev-leave-active {
  transition: opacity 180ms ease-out, transform 220ms cubic-bezier(0.2, 0, 0, 1);
}

.wrapped-swap-next-enter-from {
  opacity: 0;
  transform: translate3d(26px, 0, 0);
}

.wrapped-swap-next-leave-to {
  opacity: 0;
  transform: translate3d(-18px, 0, 0);
}

.wrapped-swap-prev-enter-from {
  opacity: 0;
  transform: translate3d(-26px, 0, 0);
}

.wrapped-swap-prev-leave-to {
  opacity: 0;
  transform: translate3d(18px, 0, 0);
}

.wrapped-deck.is-presenting,
.wrapped-deck:fullscreen {
  position: fixed;
  inset: 0;
  z-index: 3000;
  width: 100vw;
  height: 100vh;
  height: 100dvh;
  padding: var(--space-4);
  overflow-y: auto;
  border-radius: 0;
  background: var(--c-bg-deep);
}

.wrapped-cover {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
  gap: var(--space-4);
  align-items: center;
  min-height: 420px;
  padding: var(--space-4) var(--space-3);
  overflow: hidden;
}

.wrapped-cover__glow {
  position: absolute;
  inset: -20% -10% auto auto;
  width: 420px;
  height: 420px;
  border-radius: 50%;
  background: radial-gradient(circle, color-mix(in srgb, var(--chapter-accent-2) 34%, transparent), transparent 68%);
  filter: blur(4px);
  pointer-events: none;
  animation: wrapped-float 9s ease-in-out infinite alternate;
}

.wrapped-cover__copy {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.6rem;
  animation: wrapped-rise 440ms cubic-bezier(0.2, 0, 0, 1) both;
}

.wrapped-archetype__label {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.wrapped-archetype__title {
  margin: 0;
  font-size: clamp(2rem, 4.6vw, 3.4rem);
  font-weight: 800;
  line-height: 1.02;
  letter-spacing: -0.03em;
  text-wrap: balance;
  background: linear-gradient(110deg, var(--c-text) 18%, var(--chapter-accent-2, var(--c-warning)) 48%, var(--c-text) 82%);
  background-size: 200% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  animation: wrapped-shine 9s ease-in-out infinite alternate;
}

.wrapped-archetype__tagline {
  margin: 0;
  max-width: 52ch;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
  text-wrap: pretty;
}

.wrapped-cover__sub {
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.wrapped-traits {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-2);
  width: 100%;
  max-width: 520px;
  margin: 0.2rem 0 0;
  padding: 0;
  list-style: none;
}

.wrapped-trait {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.wrapped-trait__head {
  display: flex;
  justify-content: space-between;
  gap: 0.35rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 600;
}

.wrapped-trait__track {
  height: 0.35rem;
  border-radius: var(--radius-pill);
  background: var(--c-surface-1);
  overflow: hidden;
}

.wrapped-trait__fill {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--chapter-accent), var(--chapter-accent-2));
  transform-origin: left center;
  animation: wrapped-trait-grow 720ms cubic-bezier(0.2, 0, 0, 1) both;
  animation-delay: calc(var(--trait-index, 0) * 90ms + 180ms);
}

.wrapped-cover__edition {
  margin: 0.3rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  font-variant-numeric: tabular-nums;
}

.wrapped-hero__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.wrapped-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.2rem 0.6rem;
  border: 1px solid color-mix(in srgb, var(--c-primary) 35%, var(--c-border-subtle));
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-primary) 10%, transparent);
  color: var(--c-link);
  font-size: var(--fs-xs);
  font-weight: 600;
  text-decoration: none;
}

.wrapped-tag {
  transition: color 140ms ease-out, border-color 140ms ease-out, background-color 140ms ease-out, scale 120ms ease-out;
}

.wrapped-tag:hover {
  color: var(--c-link-hover);
  border-color: var(--c-link);
}

.wrapped-tag:active {
  scale: 0.97;
}

.wrapped-tag small {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.wrapped-empty-note {
  margin: 0;
  padding: 0.6rem 0.75rem;
  border: 1px dashed var(--c-border);
  border-radius: var(--radius-md);
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.wrapped-cover__actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-top: 0.4rem;
}

.wrapped-cover__actions .q-btn,
.wrapped-deck__footer .q-btn {
  transition: scale 120ms ease-out;
}

.wrapped-cover__actions .q-btn:not(.disabled):active,
.wrapped-deck__footer .q-btn:not(.disabled):active {
  scale: 0.96;
}

.wrapped-cover__numbers {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2);
  animation: wrapped-rise 440ms cubic-bezier(0.2, 0, 0, 1) 110ms both;
}

.wrapped-mini-stat,
.wrapped-stat {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.85rem 0.95rem;
  overflow: hidden;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-surface) 78%, transparent);
  transition: transform 180ms ease-out, border-color 180ms ease-out, box-shadow 180ms ease-out;
}

.wrapped-mini-stat:hover,
.wrapped-stat:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--chapter-accent) 42%, var(--c-border));
  box-shadow: 0 12px 24px -20px color-mix(in srgb, var(--chapter-accent) 68%, transparent);
}

.wrapped-mini-stat::before,
.wrapped-stat::before,
.wrapped-card::before {
  content: '';
  position: absolute;
  inset: 0 auto 0 0;
  width: 2px;
  background: linear-gradient(180deg, transparent, var(--chapter-accent), transparent);
  opacity: 0;
  transition: opacity 180ms ease-out;
}

.wrapped-mini-stat:hover::before,
.wrapped-stat:hover::before,
.wrapped-card:hover::before {
  opacity: 1;
}

.wrapped-mini-stat__label,
.wrapped-stat__label {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.wrapped-mini-stat__value,
.wrapped-stat__value {
  color: var(--c-text);
  font-size: clamp(1.3rem, 2.2vw, 1.75rem);
  font-weight: 700;
  line-height: 1.15;
  font-variant-numeric: tabular-nums;
}

.wrapped-mini-stat__detail,
.wrapped-stat__detail {
  overflow: hidden;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wrapped-chapter__head {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  margin-bottom: var(--space-4);
  animation: wrapped-rise 420ms cubic-bezier(0.2, 0, 0, 1) both;
}

.wrapped-chapter__title {
  margin: 0;
  font-size: clamp(1.5rem, 3.2vw, 2.2rem);
  font-weight: 750;
  line-height: 1.1;
  letter-spacing: -0.02em;
  text-wrap: balance;
}

.wrapped-chapter__lead {
  margin: 0;
  max-width: 78ch;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.55;
  text-wrap: pretty;
}

.wrapped-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-2);
  margin-bottom: var(--space-4);
}

.wrapped-panel {
  margin-top: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-md);
  background: var(--c-card);
  animation: wrapped-rise 420ms cubic-bezier(0.2, 0, 0, 1) 120ms both;
}

.wrapped-panel__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin-bottom: var(--space-2);
}

.wrapped-panel__title {
  margin: 0;
  font-size: var(--fs-md);
  font-weight: 700;
}

.wrapped-panel__meta {
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
}

.wrapped-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}

.wrapped-card {
  position: relative;
  padding: var(--space-3);
  overflow: hidden;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-md);
  background: var(--c-card);
  transition: transform 180ms ease-out, border-color 180ms ease-out, box-shadow 180ms ease-out;
  animation: wrapped-rise 420ms cubic-bezier(0.2, 0, 0, 1) both;
}

.wrapped-card:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--chapter-accent) 42%, var(--c-border));
  box-shadow: 0 12px 24px -20px color-mix(in srgb, var(--chapter-accent) 68%, transparent);
}

.wrapped-stats .wrapped-stat,
.wrapped-grid .wrapped-card {
  animation: wrapped-rise 420ms cubic-bezier(0.2, 0, 0, 1) both;
}

.wrapped-stats .wrapped-stat:nth-child(1),
.wrapped-grid .wrapped-card:nth-child(1) {
  animation-delay: 50ms;
}

.wrapped-stats .wrapped-stat:nth-child(2),
.wrapped-grid .wrapped-card:nth-child(2) {
  animation-delay: 100ms;
}

.wrapped-stats .wrapped-stat:nth-child(3),
.wrapped-grid .wrapped-card:nth-child(3) {
  animation-delay: 150ms;
}

.wrapped-stats .wrapped-stat:nth-child(4),
.wrapped-grid .wrapped-card:nth-child(4) {
  animation-delay: 200ms;
}

.wrapped-stats .wrapped-stat:nth-child(5),
.wrapped-grid .wrapped-card:nth-child(5) {
  animation-delay: 250ms;
}

.wrapped-stats .wrapped-stat:nth-child(6),
.wrapped-grid .wrapped-card:nth-child(6) {
  animation-delay: 300ms;
}

.wrapped-card--wide {
  grid-column: 1 / -1;
}

.wrapped-card--wide .wrapped-pair {
  max-width: 560px;
}

.wrapped-card--hero {
  border-color: color-mix(in srgb, var(--c-primary) 35%, var(--c-border-subtle));
  background:
    linear-gradient(150deg, color-mix(in srgb, var(--c-primary) 12%, transparent), transparent 55%),
    var(--c-card);
}

.wrapped-card__eyebrow {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.wrapped-card__title {
  margin: 0.35rem 0 0.4rem;
  font-size: var(--fs-md);
  font-weight: 700;
  line-height: 1.3;
  text-wrap: balance;
  overflow-wrap: anywhere;
}

.wrapped-card__title .wrapped-list__link {
  display: inline;
  overflow: visible;
  text-overflow: clip;
  white-space: normal;
}

.wrapped-big-value {
  display: block;
  margin: 0.2rem 0;
  color: var(--c-text);
  font-size: clamp(1.7rem, 3vw, 2.3rem);
  font-weight: 800;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}

.wrapped-big-value.is-negative {
  color: var(--c-negative);
}

.wrapped-card__detail {
  margin: 0.25rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.wrapped-card__empty,
.wrapped-note {
  margin: 0.25rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.wrapped-card__fineprint {
  margin: 0.5rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.45;
}

.wrapped-note {
  margin-top: var(--space-3);
}

.wrapped-list {
  margin: 0.3rem 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.wrapped-list li {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
  padding-bottom: 0.4rem;
  border-bottom: 1px solid var(--c-border-subtle);
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.wrapped-list li:last-child {
  padding-bottom: 0;
  border-bottom: 0;
}

.wrapped-list__link {
  color: var(--c-text);
  font-weight: 600;
  text-decoration: none;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wrapped-list__link:hover {
  color: var(--c-link);
}

.wrapped-breakdown {
  margin: 0.75rem 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.wrapped-breakdown li {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  padding-bottom: 0.4rem;
  border-bottom: 1px solid var(--c-border-subtle);
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.wrapped-breakdown li:last-child {
  padding-bottom: 0;
  border-bottom: 0;
}

.wrapped-breakdown strong {
  color: var(--c-text);
  font-variant-numeric: tabular-nums;
}

.wrapped-pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2);
  margin-top: 0.4rem;
}

.wrapped-pair > div {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.wrapped-share {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 0.65fr);
  gap: var(--space-3);
  align-items: start;
}

.wrapped-share__canvas {
  overflow: hidden;
  border: 1px solid color-mix(in srgb, var(--chapter-accent) 32%, var(--c-border-subtle));
  border-radius: var(--radius-md);
  background: var(--c-bg-deep);
  box-shadow: 0 26px 48px -34px color-mix(in srgb, var(--chapter-accent) 70%, transparent);
  animation: wrapped-rise 440ms cubic-bezier(0.2, 0, 0, 1) 70ms both;
}

.wrapped-share__canvas canvas {
  display: block;
  width: 100%;
  height: auto;
}

.wrapped-share__panel {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.65rem;
  padding: var(--space-3);
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-md);
  background: var(--c-card);
  animation: wrapped-rise 440ms cubic-bezier(0.2, 0, 0, 1) 130ms both;
}

.wrapped-deck__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.wrapped-deck__hint {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

@keyframes wrapped-float {
  from {
    transform: translate3d(0, 0, 0) scale(1);
  }
  to {
    transform: translate3d(-24px, 18px, 0) scale(1.08);
  }
}

@keyframes wrapped-drift {
  from {
    transform: translate3d(0, 0, 0) scale(1);
  }
  to {
    transform: translate3d(28px, -22px, 0) scale(1.12);
  }
}

@keyframes wrapped-rise {
  from {
    opacity: 0;
    translate: 0 14px;
  }
  to {
    opacity: 1;
    translate: 0 0;
  }
}

@keyframes wrapped-trait-grow {
  from {
    transform: scaleX(0);
  }
  to {
    transform: scaleX(1);
  }
}

@keyframes wrapped-shine {
  from {
    background-position: 0% 50%;
  }
  to {
    background-position: 100% 50%;
  }
}

@media (max-width: 860px) {
  .wrapped-cover,
  .wrapped-share {
    grid-template-columns: minmax(0, 1fr);
  }

  .wrapped-cover {
    min-height: 0;
  }

  .wrapped-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 600px) {
  .wrapped-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .wrapped-traits {
    grid-template-columns: minmax(0, 1fr);
  }

  .wrapped-deck__dot-label {
    display: none;
  }

  .wrapped-deck__dot {
    padding: 0.4rem;
  }

  .wrapped-deck__controls {
    width: 100%;
    justify-content: flex-end;
  }

  .wrapped-deck__hint {
    display: none;
  }

  .wrapped-deck.is-presenting,
  .wrapped-deck:fullscreen {
    padding: var(--space-3);
  }

  .wrapped-chapter {
    padding: var(--space-3);
  }
}

@media (prefers-reduced-motion: reduce) {
  .wrapped-cover__glow,
  .wrapped-atmosphere__blob,
  .wrapped-chapter__head,
  .wrapped-cover__copy,
  .wrapped-cover__numbers,
  .wrapped-panel,
  .wrapped-share__canvas,
  .wrapped-share__panel,
  .wrapped-stat,
  .wrapped-card,
  .wrapped-trait__fill,
  .wrapped-archetype__title {
    animation: none;
  }

  .wrapped-swap-next-enter-active,
  .wrapped-swap-next-leave-active,
  .wrapped-swap-prev-enter-active,
  .wrapped-swap-prev-leave-active,
  .wrapped-deck__dot,
  .wrapped-deck__dot-mark,
  .wrapped-progress__fill,
  .wrapped-tag,
  .wrapped-card,
  .wrapped-stat,
  .wrapped-mini-stat,
  .wrapped-deck__controls .q-btn,
  .wrapped-cover__actions .q-btn,
  .wrapped-deck__footer .q-btn {
    transition: none;
  }

  .wrapped-card:hover,
  .wrapped-stat:hover,
  .wrapped-mini-stat:hover {
    transform: none;
  }

  .wrapped-tag:active,
  .wrapped-deck__dot:active,
  .wrapped-deck__controls .q-btn:active,
  .wrapped-cover__actions .q-btn:active,
  .wrapped-deck__footer .q-btn:active {
    scale: 1;
  }
}
</style>
