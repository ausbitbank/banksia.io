<template>
  <section class="vibe-card" :class="{ 'vibe-card--compact': compact }" aria-labelledby="vibe-card-title">
    <div class="vibe-card__head">
      <div>
        <div class="vibe-card__eyebrow">
          <q-icon name="auto_awesome" size="15px" aria-hidden="true" />
          Shareable profile card
        </div>
        <h2 id="vibe-card-title" class="vibe-card__title">@{{ name }}’s vibe card</h2>
        <p v-if="!compact" class="vibe-card__intro">
          Join date, follow counts, badges and three posts, rendered in your browser.
          One click makes a PNG for X, Bluesky, Mastodon or Discord.
        </p>
      </div>
      <router-link v-if="name" :to="profilePath" class="vibe-card__link">
        Open full card
        <q-icon name="arrow_forward" size="15px" aria-hidden="true" />
      </router-link>
    </div>

    <div v-if="loading" class="vibe-card__state" role="status">
      <q-spinner-puff size="1.5em" color="primary" />
      <span>Reading @{{ name }}’s Hive identity…</span>
    </div>

    <div v-else-if="error" class="vibe-card__state vibe-card__state--error" role="alert">
      <q-icon name="warning_amber" size="1.4em" aria-hidden="true" />
      <span>{{ error }}</span>
      <q-btn flat dense no-caps color="primary" label="Try again" @click="load(true)" />
    </div>

    <template v-else-if="model">
      <div class="vibe-card__preview">
        <canvas
          ref="canvas"
          :width="model.width"
          :height="model.height"
          role="img"
          :aria-label="canvasLabel"
        ></canvas>
      </div>
      <div class="vibe-card__actions">
        <p class="vibe-card__caption">{{ shareText }}</p>
        <share-card-actions
          :filename="filename"
          :title="shareTitle"
          :text="shareText"
          :url="shareUrl"
          :get-blob="getBlob"
        />
      </div>
    </template>
  </section>
</template>

<script>
import { BASE_URL } from 'src/config/brand'
import { buildVibeCardModel, drawVibeCard, fetchVibeCardInputs, renderVibeCardBlob } from 'src/services/vibeCard'
import ShareCardActions from 'components/share/ShareCardActions.vue'

function scheduleIdle (callback) {
  if (typeof window === 'undefined') {
    callback()
    return null
  }
  const idle = window.requestIdleCallback || (fn => window.setTimeout(fn, 80))
  return idle(callback, { timeout: 1200 })
}

export default {
  name: 'VibeCardStudio',
  components: { ShareCardActions },
  props: {
    account: { type: Object, default: null },
    theme: { type: Object, default: null },
    compact: { type: Boolean, default: false }
  },
  data () {
    return {
      loading: false,
      error: '',
      model: null,
      requestToken: 0,
      idleHandle: null
    }
  },
  computed: {
    name () {
      return String(this.account?.name || this.model?.author || '').trim().toLowerCase()
    },
    profilePath () {
      return this.name ? '/@' + this.name + '/vibe' : '/'
    },
    shareUrl () {
      return this.name ? BASE_URL + '/@' + this.name + '/vibe' : BASE_URL
    },
    shareTitle () {
      return this.name ? '@' + this.name + '’s Hive vibe card' : 'A Hive vibe card'
    },
    shareText () {
      if (!this.model) return ''
      const followers = this.model.followers === null
        ? ''
        : ' · ' + this.model.followersLabel + ' followers'
      return '@' + this.model.author + '’s Hive vibe card — ' +
        this.model.age + followers + '. ' + this.model.stillHere + '.'
    },
    canvasLabel () {
      if (!this.model) return 'Profile vibe card'
      return 'Vibe card for @' + this.model.author + ': ' + this.model.age +
        ', ' + this.model.followersLabel + ' followers, ' +
        this.model.followingLabel + ' following, ' + this.model.stillHere + '.'
    },
    filename () {
      return 'banksia-vibe-' + (this.name || 'hive') + '.png'
    }
  },
  watch: {
    'account.name' () {
      this.load()
    },
    theme () {
      this.load()
    }
  },
  mounted () {
    this.idleHandle = scheduleIdle(() => this.load())
  },
  beforeUnmount () {
    this.requestToken += 1
    if (this.idleHandle && typeof window !== 'undefined' && window.cancelIdleCallback) {
      window.cancelIdleCallback(this.idleHandle)
    }
  },
  methods: {
    async load (force = false) {
      const name = String(this.account?.name || '').trim().toLowerCase()
      if (!name) return
      const token = ++this.requestToken
      this.loading = true
      this.error = ''
      try {
        const input = await fetchVibeCardInputs(name, { theme: this.theme, force })
        if (token !== this.requestToken) return
        this.model = buildVibeCardModel(input)
        // The canvas is behind `v-else-if="model"`; clear loading first so the
        // element exists by the time nextTick resolves.
        this.loading = false
        await this.$nextTick()
        this.renderCard()
      } catch (error) {
        if (token !== this.requestToken) return
        this.error = error?.message || 'Could not build this vibe card.'
      } finally {
        if (token === this.requestToken) this.loading = false
      }
    },
    renderCard () {
      const canvas = this.$refs.canvas
      if (!canvas || !this.model) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      drawVibeCard(ctx, this.model)
    },
    getBlob () {
      if (!this.model) return Promise.reject(new Error('The vibe card is not ready yet.'))
      return renderVibeCardBlob(this.model)
    }
  }
}
</script>

<style scoped>
.vibe-card {
  padding: var(--space-4);
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  background:
    radial-gradient(circle at 100% 0, color-mix(in srgb, var(--c-primary) 12%, transparent), transparent 42%),
    var(--c-surface);
}

.vibe-card--compact {
  padding: var(--space-3);
}

.vibe-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}

.vibe-card__eyebrow {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.07em;
  text-transform: uppercase;
}

.vibe-card__title {
  margin: 0.15rem 0 0;
  color: var(--c-text);
  font-size: var(--fs-md);
  font-weight: 600;
  line-height: 1.25;
}

.vibe-card__intro {
  max-width: 70ch;
  margin: 0.35rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.vibe-card__link {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  color: var(--c-link);
  font-size: var(--fs-xs);
  font-weight: 500;
  text-decoration: none;
}

.vibe-card__link:hover {
  color: var(--c-link-hover);
  text-decoration: none;
}

.vibe-card__preview {
  overflow: hidden;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-md);
  background: var(--c-bg-deep);
}

.vibe-card__preview canvas {
  display: block;
  width: 100%;
  height: auto;
}

.vibe-card__actions {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-top: var(--space-3);
}

.vibe-card__caption {
  flex: 1 1 320px;
  min-width: 0;
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.vibe-card__state {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: var(--space-3);
  border: 1px dashed var(--c-border);
  border-radius: var(--radius-md);
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
}

.vibe-card__state--error {
  border-style: solid;
  border-color: color-mix(in srgb, var(--c-negative) 45%, var(--c-border));
  color: var(--c-negative);
}
</style>
