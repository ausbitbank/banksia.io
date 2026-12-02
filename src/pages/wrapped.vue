<template>
  <q-page class="wrapped-page">
    <div class="wrapped-shell">
      <header class="wrapped-head">
        <div class="wrapped-head__copy">
          <div class="wrapped-head__eyebrow">
            <q-icon name="auto_awesome" size="16px" aria-hidden="true" />
            Hive Wrapped {{ year }}
          </div>
          <h1 class="wrapped-head__title">@{{ username }}’s year on Hive</h1>
          <p class="wrapped-head__intro">
            A year in review computed in your browser from public posts and account history.
            No Wrapped backend, no key, nothing uploaded.
          </p>
        </div>
        <div class="wrapped-head__actions">
          <q-btn flat no-caps icon="person" label="Account" :to="'/@' + username" />
          <q-btn flat no-caps icon="edit_note" label="Compose" to="/compose" />
          <share-card-actions
            v-if="model"
            :filename="filename"
            :title="shareTitle"
            :text="shareText"
            :url="shareUrl"
            :get-blob="getBlob"
          />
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
          <span>Posts, replies, rewards and Lightning tips from public chain history.</span>
        </div>
      </div>

      <template v-else-if="summary">
        <section class="wrapped-hero" aria-labelledby="wrapped-hero-title">
          <div class="wrapped-hero__copy">
            <div class="wrapped-hero__label">HIVE WRAPPED {{ summary.year }}</div>
            <h2 id="wrapped-hero-title" class="wrapped-hero__name">{{ heroName }}</h2>
            <p class="wrapped-hero__headline">{{ headline }}</p>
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
            <p v-else class="wrapped-hero__empty">No tagged posts this year yet.</p>
          </div>
          <div class="wrapped-hero__canvas">
            <canvas
              ref="canvas"
              :width="model ? model.width : 1200"
              :height="model ? model.height : 630"
              role="img"
              :aria-label="canvasLabel"
            ></canvas>
          </div>
        </section>

        <div class="wrapped-stats">
          <article v-for="stat in heroStats" :key="stat.label" class="wrapped-stat">
            <span class="wrapped-stat__label">{{ stat.label }}</span>
            <strong class="wrapped-stat__value">{{ stat.value }}</strong>
            <small v-if="stat.detail" class="wrapped-stat__detail">{{ stat.detail }}</small>
          </article>
        </div>

        <div class="wrapped-grid">
          <section class="wrapped-card" aria-labelledby="wrapped-tags-title">
            <div class="wrapped-card__eyebrow"><q-icon name="sell" size="14px" aria-hidden="true" /> Top tags</div>
            <h2 id="wrapped-tags-title" class="wrapped-card__title">What you wrote about</h2>
            <ol v-if="topTags.length" class="wrapped-list">
              <li v-for="tag in topTags" :key="tag.tag">
                <router-link :to="'/trending/' + tag.tag" class="wrapped-list__link">#{{ tag.tag }}</router-link>
                <span>{{ tag.count }} {{ tag.count === 1 ? 'post' : 'posts' }}</span>
              </li>
            </ol>
            <p v-else class="wrapped-card__empty">No tags to count yet.</p>
          </section>

          <section class="wrapped-card" aria-labelledby="wrapped-replies-title">
            <div class="wrapped-card__eyebrow"><q-icon name="forum" size="14px" aria-hidden="true" /> Who you replied to</div>
            <h2 id="wrapped-replies-title" class="wrapped-card__title">Your conversation partner</h2>
            <template v-if="summary.replies.top">
              <router-link :to="'/@' + summary.replies.top.account" class="wrapped-big-value">
                @{{ summary.replies.top.account }}
              </router-link>
              <p class="wrapped-card__detail">
                {{ summary.replies.top.count }} {{ summary.replies.top.count === 1 ? 'reply' : 'replies' }}
                in {{ summary.year }} · {{ summary.replies.count }} replies in total
              </p>
            </template>
            <p v-else class="wrapped-card__empty">No replies found this year.</p>
          </section>

          <section class="wrapped-card" aria-labelledby="wrapped-discussed-title">
            <div class="wrapped-card__eyebrow"><q-icon name="forum" size="14px" aria-hidden="true" /> Most-discussed post</div>
            <h2 id="wrapped-discussed-title" class="wrapped-card__title">
              <router-link v-if="discussed" :to="postLink(discussed)" class="wrapped-list__link">
                {{ discussed.title }}
              </router-link>
              <span v-else>No discussion yet</span>
            </h2>
            <template v-if="discussed">
              <strong class="wrapped-big-value">{{ discussedLabel }}</strong>
              <p class="wrapped-card__detail">
                {{ payoutLabel(discussed.payoutHbd) }} payout · {{ dateLabel(discussed.created) }}
              </p>
            </template>
            <p v-else class="wrapped-card__detail">
              No replies this year. The comment section is still waiting.
            </p>
          </section>

          <section class="wrapped-card" aria-labelledby="wrapped-hp-title">
            <div class="wrapped-card__eyebrow"><q-icon name="trending_up" size="14px" aria-hidden="true" /> HP grown</div>
            <h2 id="wrapped-hp-title" class="wrapped-card__title">Your stake over the year</h2>
            <strong class="wrapped-big-value" :class="{ 'is-negative': summary.hp.grown < 0 }">{{ hpGrownLabel }}</strong>
            <p class="wrapped-card__detail">{{ hpDetail }}</p>
          </section>

          <section v-if="controversial" class="wrapped-card wrapped-card--wide" aria-labelledby="wrapped-controversial-title">
            <div class="wrapped-card__eyebrow"><q-icon name="local_fire_department" size="14px" aria-hidden="true" /> Most controversial post</div>
            <h2 id="wrapped-controversial-title" class="wrapped-card__title">
              <router-link :to="postLink(controversial)" class="wrapped-list__link">{{ controversial.title }}</router-link>
            </h2>
            <p class="wrapped-card__detail">
              {{ controversial.downvotes }} {{ controversial.downvotes === 1 ? 'downvote' : 'downvotes' }}
              · {{ controversial.upvotes }} {{ controversial.upvotes === 1 ? 'upvote' : 'upvotes' }}
              · {{ payoutLabel(controversial.payoutHbd) }} payout
            </p>
          </section>

          <section class="wrapped-card" aria-labelledby="wrapped-first-title">
            <div class="wrapped-card__eyebrow"><q-icon name="first_page" size="14px" aria-hidden="true" /> First post</div>
            <h2 id="wrapped-first-title" class="wrapped-card__title">
              <router-link v-if="summary.posts.first" :to="postLink(summary.posts.first)" class="wrapped-list__link">
                {{ summary.posts.first.title }}
              </router-link>
              <span v-else>No post yet</span>
            </h2>
            <p class="wrapped-card__detail">
              {{ summary.posts.first ? dateLabel(summary.posts.first.created) : 'Your first post of the year will appear here.' }}
            </p>
          </section>

          <section class="wrapped-card" aria-labelledby="wrapped-last-title">
            <div class="wrapped-card__eyebrow"><q-icon name="last_page" size="14px" aria-hidden="true" /> Last post</div>
            <h2 id="wrapped-last-title" class="wrapped-card__title">
              <router-link v-if="summary.posts.last" :to="postLink(summary.posts.last)" class="wrapped-list__link">
                {{ summary.posts.last.title }}
              </router-link>
              <span v-else>No post yet</span>
            </h2>
            <p class="wrapped-card__detail">
              {{ summary.posts.last ? dateLabel(summary.posts.last.created) : 'Your last post of the year will appear here.' }}
            </p>
          </section>
        </div>

        <p class="wrapped-note">
          {{ summary.posts.count }} posts counted in {{ summary.year }}.
          <template v-if="summary.posts.truncated || summary.historyTruncated">
            This is a partial read: the chain history window was capped, so some older activity may be missing.
          </template>
          <template v-else>
            Computed locally from public chain data. Nothing was uploaded.
          </template>
        </p>
      </template>
    </div>
  </q-page>
</template>

<script>
import moment from 'src/utils/time'
import { BASE_URL, setPageMeta } from 'src/utils/pageMeta'
import { fetchWrappedSummary, normalizeWrappedYear, wrappedSeasonYear } from 'src/services/wrapped'
import { buildWrappedCardModel, drawWrappedCard, renderWrappedCardBlob } from 'src/services/wrappedCard'
import ShareCardActions from 'components/share/ShareCardActions.vue'

function signedHp (value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return '—'
  const sign = number > 0 ? '+' : ''
  return sign + number.toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: Math.abs(number) >= 100 ? 0 : 1
  }) + ' HP'
}

export default {
  name: 'WrappedPage',
  components: { ShareCardActions },
  data () {
    return {
      username: String(this.$route.params.username || '').trim().replace(/^@+/, '').toLowerCase(),
      year: this.$route.params.year ? normalizeWrappedYear(this.$route.params.year) : wrappedSeasonYear(),
      account: null,
      summary: null,
      model: null,
      loading: false,
      error: '',
      requestToken: 0
    }
  },
  computed: {
    topTags () {
      return Array.isArray(this.summary?.tags) ? this.summary.tags : []
    },
    heroName () {
      return this.summary?.author ? '@' + this.summary.author : '@' + this.username
    },
    headline () {
      if (!this.summary) return ''
      const bits = []
      if (this.summary.posts.count) bits.push(this.summary.posts.count + ' posts')
      if (this.summary.tags[0]) bits.push('#' + this.summary.tags[0].tag + ' led your year')
      if (this.summary.replies.top) bits.push('you replied to @' + this.summary.replies.top.account + ' most')
      return bits.join(' · ') || 'A quiet year on Hive.'
    },
    heroStats () {
      if (!this.summary) return []
      return [
        { label: 'Posts', value: String(this.summary.posts.count), detail: this.summary.posts.top ? this.summary.posts.top.title : '' },
        { label: 'Replies', value: String(this.summary.replies.count), detail: this.summary.replies.top ? 'mostly to @' + this.summary.replies.top.account : '' },
        { label: 'Most discussed', value: this.discussedLabel, detail: this.discussed ? this.discussed.title : '' },
        { label: 'HP grown', value: this.hpGrownLabel, detail: 'from rewards and power-ups' }
      ]
    },
    discussed () {
      return this.summary?.discussed || null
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
        hp.rewards ? hp.rewards.toLocaleString('en-US') + ' HP rewards' : '',
        hp.poweredUp ? hp.poweredUp.toLocaleString('en-US') + ' HP powered up' : '',
        hp.poweredDown ? hp.poweredDown.toLocaleString('en-US') + ' HP powered down' : ''
      ].filter(Boolean).join(' · ') || 'No reward or power-up activity found.'
    },
    controversial () {
      return this.summary?.controversial || null
    },
    shareTitle () {
      return '@' + this.username + ' — Hive Wrapped ' + this.year
    },
    shareText () {
      if (!this.summary) return ''
      const tags = this.topTags.slice(0, 2).map(tag => '#' + tag.tag).join(' ')
      const bits = [this.summary.posts.count + ' posts']
      if (tags) bits.push(tags)
      if (this.discussed) bits.push(this.discussed.comments + ' replies on one post')
      bits.push(this.hpGrownLabel + ' grown')
      return 'My ' + this.year + ' on Hive: ' + bits.join(' · ') + '.'
    },
    shareUrl () {
      return BASE_URL + '/@' + this.username + '/wrapped/' + this.year
    },
    filename () {
      return 'banksia-wrapped-' + this.username + '-' + this.year + '.png'
    },
    canvasLabel () {
      if (!this.summary) return 'Hive Wrapped card'
      return 'Hive Wrapped ' + this.year + ' for @' + this.summary.author + ': ' +
        this.summary.posts.count + ' posts, ' + this.discussedLabel + ' on the most-discussed post, ' +
        this.hpGrownLabel + ' grown.'
    }
  },
  watch: {
    '$route.params.username' () {
      this.load()
    },
    '$route.params.year' () {
      this.load()
    }
  },
  created () {
    this.load()
  },
  beforeUnmount () {
    this.requestToken += 1
  },
  methods: {
    async load (force = false) {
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
      this.loading = true
      this.error = ''
      try {
        const result = await fetchWrappedSummary(name, year, { force })
        if (token !== this.requestToken) return
        this.account = result.account
        this.summary = result.summary
        this.model = buildWrappedCardModel({ account: result.account, summary: result.summary })
        // The canvas only exists once the loading branch is gone; clear it
        // before waiting for the DOM so the first paint is the card itself.
        this.loading = false
        this.updateMeta()
        await this.$nextTick()
        this.renderCard()
      } catch (error) {
        if (token !== this.requestToken) return
        this.error = error?.message || 'Could not build this Wrapped page.'
      } finally {
        if (token === this.requestToken) this.loading = false
      }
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
    updateMeta () {
      const summary = this.summary
      if (!summary) return
      const tags = summary.tags.slice(0, 3).map(tag => '#' + tag.tag).join(', ')
      const description = [
        summary.posts.count + ' posts in ' + summary.year,
        tags ? 'top tags ' + tags : '',
        summary.discussed ? summary.discussed.comments + ' replies on the most-discussed post' : '',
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
      const parsed = moment(value)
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
  padding-bottom: var(--space-6);
}

.wrapped-shell {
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

.wrapped-head__copy {
  min-width: 0;
}

.wrapped-head__eyebrow {
  display: flex;
  align-items: center;
  gap: 0.35rem;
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
}

.wrapped-head__intro {
  max-width: 70ch;
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.55;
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

.wrapped-hero {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-4);
  border: 1px solid color-mix(in srgb, var(--c-primary) 30%, var(--c-border));
  border-radius: var(--radius-card);
  background:
    radial-gradient(circle at 100% 0, color-mix(in srgb, var(--c-secondary) 18%, transparent), transparent 42%),
    var(--c-surface);
}

.wrapped-hero__label {
  color: var(--c-warning);
  font-size: var(--fs-2xs);
  font-weight: 800;
  letter-spacing: 0.12em;
}

.wrapped-hero__name {
  margin: 0.2rem 0 0;
  font-size: clamp(2rem, 4.4vw, 3.2rem);
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.03em;
}

.wrapped-hero__headline {
  margin: 0.5rem 0 0;
  color: var(--c-text-soft);
  font-size: var(--fs-sm);
  line-height: 1.5;
}

.wrapped-hero__tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: var(--space-3);
}

.wrapped-tag {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.18rem 0.55rem;
  border: 1px solid color-mix(in srgb, var(--c-primary) 38%, transparent);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--c-primary) 10%, transparent);
  color: var(--c-link-soft);
  font-size: var(--fs-xs);
  font-weight: 600;
  text-decoration: none;
}

.wrapped-tag small {
  color: var(--c-text-faint);
  font-weight: 500;
}

.wrapped-hero__empty {
  margin: var(--space-3) 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
}

.wrapped-hero__canvas {
  overflow: hidden;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  background: var(--c-bg-deep);
}

.wrapped-hero__canvas canvas {
  display: block;
  width: 100%;
  height: auto;
}

.wrapped-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.6rem;
  margin-top: var(--space-4);
}

.wrapped-stat {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
  padding: 0.7rem 0.8rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.wrapped-stat__label {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.wrapped-stat__value {
  color: var(--c-text);
  font-size: var(--fs-md);
  font-weight: 700;
  line-height: 1.2;
}

.wrapped-stat__detail {
  overflow: hidden;
  color: var(--c-text-subtle);
  font-size: var(--fs-2xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wrapped-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.7rem;
  margin-top: var(--space-4);
}

.wrapped-card {
  min-width: 0;
  padding: var(--space-4);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  background: var(--c-surface);
}

.wrapped-card--wide {
  grid-column: 1 / -1;
}

.wrapped-card__eyebrow {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.wrapped-card__title {
  margin: 0.2rem 0 0.55rem;
  color: var(--c-text);
  font-size: var(--fs-base);
  font-weight: 600;
  line-height: 1.35;
}

.wrapped-card__detail {
  margin: 0.35rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.wrapped-card__empty {
  margin: 0;
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
}

.wrapped-big-value {
  display: inline-block;
  color: var(--c-text);
  font-size: clamp(1.35rem, 3vw, 2rem);
  font-weight: 700;
  line-height: 1.15;
  text-decoration: none;
}

.wrapped-big-value.is-negative {
  color: var(--c-warning);
}

a.wrapped-big-value:hover {
  color: var(--c-link-hover);
  text-decoration: none;
}

.wrapped-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.wrapped-list li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  padding-bottom: 0.4rem;
  border-bottom: 1px solid var(--border-subtle);
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
}

.wrapped-list li:last-child {
  padding-bottom: 0;
  border-bottom: 0;
}

.wrapped-list__link {
  color: var(--c-link);
  font-weight: 600;
  text-decoration: none;
}

.wrapped-list__link:hover {
  color: var(--c-link-hover);
  text-decoration: underline;
}

.wrapped-note {
  margin: var(--space-4) 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

@media (max-width: 899px) {
  .wrapped-hero {
    grid-template-columns: 1fr;
  }

  .wrapped-stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 599px) {
  .wrapped-grid {
    grid-template-columns: 1fr;
  }

  .wrapped-shell {
    padding: var(--space-4) var(--space-3) var(--space-5);
  }
}
</style>
