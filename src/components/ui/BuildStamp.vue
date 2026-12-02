<template>
  <router-link
    class="build-stamp"
    :class="'build-stamp--' + tone"
    :to="{ path: '/about', hash: '#build' }"
    :title="title"
    :aria-label="title"
  >
    <span class="build-stamp__dot" aria-hidden="true"></span>
    <span class="build-stamp__commit">build {{ commitLabel }}</span>
    <span class="build-stamp__sep" aria-hidden="true">·</span>
    <span class="build-stamp__age">{{ ageLabel }}</span>
  </router-link>
</template>

<script>
import { formatRelativeTime } from 'src/i18n'
import {
  buildInfo,
  ensureBuildInfo,
  runningBuild,
  DEV_BUILD_COMMIT
} from 'src/services/buildInfo'
import { updateNotice } from 'src/services/updateNotice'

export default {
  name: 'BuildStamp',
  data () {
    return {
      now: Date.now(),
      timer: null
    }
  },
  computed: {
    status () {
      if (updateNotice.applying) return 'applying'
      if (updateNotice.visible) return 'stale'
      return buildInfo.status
    },
    tone () {
      if (this.status === 'current') return 'current'
      if (this.status === 'stale' || this.status === 'applying') return 'pending'
      return 'unknown'
    },
    commitLabel () {
      return runningBuild.commit === DEV_BUILD_COMMIT ? DEV_BUILD_COMMIT : runningBuild.commit
    },
    ageLabel () {
      return formatRelativeTime(runningBuild.loadedAt, {
        now: this.now,
        numeric: 'auto',
        style: 'narrow'
      })
    },
    statusText () {
      if (buildInfo.checking && buildInfo.status === 'idle') return 'checking for updates'
      switch (this.status) {
        case 'current': return 'up to date'
        case 'stale': return 'update available'
        case 'applying': return 'applying update'
        case 'dev': return 'development build'
        case 'error': return 'build check failed'
        default: return 'build status unknown'
      }
    },
    title () {
      return `Build ${this.commitLabel} · loaded ${this.ageLabel} · ${this.statusText}`
    }
  },
  mounted () {
    ensureBuildInfo().catch(() => {})
    this.timer = setInterval(() => {
      this.now = Date.now()
      if (document.visibilityState !== 'visible' || buildInfo.checking) return
      ensureBuildInfo().catch(() => {})
    }, 60 * 1000)
  },
  beforeUnmount () {
    clearInterval(this.timer)
  }
}
</script>

<style scoped>
.build-stamp {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  color: var(--c-text-faint);
  font-size: inherit;
  font-variant-numeric: tabular-nums;
  font-weight: 500;
  text-decoration: none;
}

.build-stamp:hover,
.build-stamp:focus-visible {
  color: var(--c-text);
}

.build-stamp__dot {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--c-text-faint);
  box-shadow: 0 0 0 3px color-mix(in srgb, currentColor 14%, transparent);
}

.build-stamp--current .build-stamp__dot {
  background: var(--c-positive);
}

.build-stamp--pending .build-stamp__dot {
  background: var(--c-warning);
}

.build-stamp__commit {
  letter-spacing: 0.02em;
}

.build-stamp__sep,
.build-stamp__age {
  color: var(--c-text-faint);
}

@media (max-width: 599px) {
  .build-stamp {
    flex-basis: 100%;
    justify-content: center;
  }
}
</style>
