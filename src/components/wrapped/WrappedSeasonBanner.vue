<template>
  <aside v-if="visible" class="wrapped-banner" aria-labelledby="wrapped-banner-title">
    <div class="wrapped-banner__glow" aria-hidden="true"></div>
    <div class="wrapped-banner__copy">
      <div class="wrapped-banner__eyebrow">
        <q-icon name="auto_awesome" size="15px" aria-hidden="true" />
        Hive Wrapped {{ year }}
      </div>
      <h2 id="wrapped-banner-title" class="wrapped-banner__title">Your year on Hive, in one card.</h2>
      <p class="wrapped-banner__text">
        Your archetype, writing rhythm, top communities, boosters, rewards and the posts
        that stood out. Computed in your browser from public chain history.
      </p>
    </div>
    <div class="wrapped-banner__actions">
      <q-btn
        unelevated
        no-caps
        color="primary"
        icon="auto_awesome"
        :label="loggedIn ? 'See my Wrapped' : 'Find your Wrapped'"
        :to="target"
      />
      <q-btn flat dense no-caps color="grey" label="Not now" @click="dismiss" />
    </div>
    <q-btn
      class="wrapped-banner__close"
      flat
      dense
      round
      icon="close"
      aria-label="Dismiss Hive Wrapped banner"
      @click="dismiss"
    />
  </aside>
</template>

<script>
import { wrappedSeasonYear } from 'src/services/wrapped'

const STORAGE_PREFIX = 'banksia:wrapped:banner:v1:'

function isSeason (date) {
  const month = date.getUTCMonth()
  const day = date.getUTCDate()
  if (month === 11) return true
  if (month === 0) return day <= 31
  if (month === 10) return day >= 15
  return false
}

export default {
  name: 'WrappedSeasonBanner',
  data () {
    return {
      now: new Date(),
      dismissed: false
    }
  },
  computed: {
    year () {
      return wrappedSeasonYear(this.now.getTime())
    },
    loggedIn () {
      return Boolean(this.$hiveStore.user.username)
    },
    target () {
      const user = this.$hiveStore.user.username
      return user ? '/@' + user + '/wrapped/' + this.year : '/wrapped'
    },
    visible () {
      return !this.dismissed && isSeason(this.now)
    }
  },
  created () {
    try {
      this.dismissed = localStorage.getItem(STORAGE_PREFIX + this.year) === '1'
    } catch {
      this.dismissed = false
    }
  },
  methods: {
    dismiss () {
      this.dismissed = true
      try {
        localStorage.setItem(STORAGE_PREFIX + this.year, '1')
      } catch {
        // Dismiss for this view only when storage is unavailable.
      }
    }
  }
}
</script>

<style scoped>
.wrapped-banner {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
  overflow: hidden;
  margin-bottom: var(--space-4);
  padding: var(--space-4);
  border: 1px solid color-mix(in srgb, var(--c-primary) 34%, var(--c-border));
  border-radius: var(--radius-card);
  background:
    linear-gradient(115deg, color-mix(in srgb, var(--c-primary) 12%, var(--c-surface)), var(--c-surface) 58%),
    var(--c-surface);
}

.wrapped-banner__glow {
  position: absolute;
  top: -70px;
  right: -40px;
  width: 220px;
  height: 220px;
  border-radius: 50%;
  background: radial-gradient(circle, color-mix(in srgb, var(--c-secondary) 32%, transparent), transparent 68%);
  pointer-events: none;
}

.wrapped-banner__copy {
  position: relative;
  z-index: 1;
  min-width: 0;
  flex: 1 1 420px;
}

.wrapped-banner__eyebrow {
  display: flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.wrapped-banner__title {
  margin: 0.2rem 0 0.25rem;
  color: var(--c-text);
  font-size: clamp(1.1rem, 2vw, 1.4rem);
  font-weight: 600;
  line-height: 1.2;
}

.wrapped-banner__text {
  max-width: 74ch;
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.wrapped-banner__actions {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.wrapped-banner__close {
  position: absolute;
  top: 0.25rem;
  right: 0.25rem;
  z-index: 2;
}
</style>
