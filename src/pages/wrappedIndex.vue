<template>
  <q-page class="wrapped-index-page">
    <div class="wrapped-index">
      <header class="wrapped-index__head">
        <div class="wrapped-index__eyebrow">
          <q-icon name="auto_awesome" size="16px" aria-hidden="true" />
          Hive Wrapped
        </div>
        <h1 class="wrapped-index__title">Your year on Hive.</h1>
        <p class="wrapped-index__intro">
          A six-chapter year in review: your archetype, writing rhythm, communities,
          top boosters, rewards and votes, plus the posts that stood out. Everything is computed
          in your browser from public chain history — there is no Wrapped backend.
        </p>
      </header>

      <q-card flat bordered class="wrapped-index__card">
        <q-card-section>
          <form class="wrapped-index__form" @submit.prevent="openWrapped">
            <q-input
              v-model="username"
              outlined
              dense
              label="Hive account"
              placeholder="ausbitbank"
              autocomplete="off"
              spellcheck="false"
              :error="Boolean(error)"
              :error-message="error"
              class="wrapped-index__input"
            >
              <template #prepend><span class="wrapped-index__at">@</span></template>
            </q-input>
            <q-select
              v-model="year"
              :options="yearOptions"
              outlined
              dense
              emit-value
              map-options
              label="Year"
              class="wrapped-index__year"
            />
            <q-btn
              unelevated
              no-caps
              color="primary"
              icon="auto_awesome"
              label="Open Wrapped"
              type="submit"
            />
          </form>
        </q-card-section>
      </q-card>

      <div class="wrapped-index__features">
        <div v-for="feature in features" :key="feature.label" class="wrapped-index__feature">
          <q-icon :name="feature.icon" size="20px" aria-hidden="true" />
          <div>
            <strong>{{ feature.label }}</strong>
            <span>{{ feature.detail }}</span>
          </div>
        </div>
      </div>

      <wrapped-archive-panel class="wrapped-index__archive" />

      <p class="wrapped-index__note">
        Public reads only. Banksia needs no key and uploads nothing; saved snapshots stay in this browser.
      </p>
    </div>
  </q-page>
</template>

<script>
import { setPageMeta } from 'src/utils/pageMeta'
import { wrappedSeasonYear } from 'src/services/wrapped'
import WrappedArchivePanel from 'components/wrapped/WrappedArchivePanel.vue'

const HIVE_ACCOUNT_RE = /^[a-z][a-z0-9.-]{2,15}$/

export default {
  name: 'WrappedIndexPage',
  components: { WrappedArchivePanel },
  data () {
    return {
      username: this.$hiveStore.user.username || '',
      year: wrappedSeasonYear(),
      error: '',
      features: [
        { icon: 'auto_awesome', label: 'Your archetype', detail: 'A trait profile built from how you posted, replied, voted and powered up.' },
        { icon: 'edit_note', label: 'Writing rhythm', detail: 'Posts, words, active days, streaks and your busiest month.' },
        { icon: 'groups', label: 'Communities & boosters', detail: 'Where you posted, who you replied to and who lifted your posts.' },
        { icon: 'trending_up', label: 'Impact', detail: 'HP growth, rewards, votes cast and governance participation.' },
        { icon: 'chat_bubble', label: 'Moments', detail: 'Most-discussed post, top post and the first and last posts of the year.' }
      ]
    }
  },
  computed: {
    yearOptions () {
      const current = wrappedSeasonYear()
      return [current, current - 1, current - 2].map(value => ({ label: String(value), value }))
    }
  },
  created () {
    setPageMeta({
      title: 'Hive Wrapped — your year on Hive',
      description: 'Build a shareable year in review from public Hive history: your archetype, writing rhythm, communities, boosters, rewards, votes and top posts. No backend, no keys.',
      url: '/wrapped'
    })
  },
  methods: {
    openWrapped () {
      const name = String(this.username || '').trim().replace(/^@+/, '').toLowerCase()
      if (!HIVE_ACCOUNT_RE.test(name)) {
        this.error = 'Enter a valid Hive account name.'
        return
      }
      this.error = ''
      this.$router.push('/@' + name + '/wrapped/' + this.year)
    }
  }
}
</script>

<style scoped>
.wrapped-index-page {
  padding-bottom: var(--space-6);
}

.wrapped-index {
  width: 100%;
  max-width: 860px;
  margin: 0 auto;
  padding: var(--space-6) var(--space-4);
}

.wrapped-index__eyebrow {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.09em;
  text-transform: uppercase;
}

.wrapped-index__title {
  margin: 0.35rem 0 0.5rem;
  font-size: clamp(2rem, 5vw, 3.2rem);
  font-weight: 700;
  line-height: 1.05;
  letter-spacing: -0.03em;
}

.wrapped-index__intro {
  max-width: 68ch;
  margin: 0 0 var(--space-5);
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.6;
}

.wrapped-index__card {
  border-radius: var(--radius-card);
  background:
    radial-gradient(circle at 100% 0, color-mix(in srgb, var(--c-secondary) 14%, transparent), transparent 48%),
    var(--c-surface);
}

.wrapped-index__form {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.wrapped-index__input {
  flex: 1 1 260px;
}

.wrapped-index__year {
  flex: 0 0 130px;
}

.wrapped-index__at {
  color: var(--c-text-faint);
  font-weight: 600;
}

.wrapped-index__features {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.65rem;
  margin-top: var(--space-4);
}

.wrapped-index__feature {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  padding: 0.75rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--c-text) 3%, transparent);
}

.wrapped-index__feature .q-icon {
  color: var(--c-primary);
}

.wrapped-index__feature strong {
  display: block;
  font-size: var(--fs-sm);
}

.wrapped-index__feature span {
  display: block;
  margin-top: 0.1rem;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.4;
}

.wrapped-index__archive {
  margin-top: var(--space-4);
  text-align: left;
}

.wrapped-index__note {
  margin: var(--space-4) 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

@media (max-width: 599px) {
  .wrapped-index__features {
    grid-template-columns: 1fr;
  }
}
</style>
