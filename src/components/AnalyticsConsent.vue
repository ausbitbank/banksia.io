<template>
  <transition enter-active-class="animated fadeInUp" leave-active-class="animated fadeOutDown">
    <aside
      v-if="visible"
      class="analytics-consent"
      role="region"
      aria-label="Usage analytics consent"
    >
      <div class="analytics-consent__text">
        <strong>Usage analytics</strong>
        <p>
          Help us see which posts and features are used. First-party only: no
          cookies, no third-party trackers and no account identity.
          <a :href="privacyUrl">Privacy</a>.
        </p>
      </div>
      <div class="analytics-consent__actions">
        <q-btn flat no-caps label="Essential only" @click="deny" />
        <q-btn unelevated no-caps color="primary" label="Allow analytics" @click="allow" />
      </div>
    </aside>
  </transition>
</template>

<script>
import { analyticsConsentDecided, setAnalyticsConsent } from 'src/services/usageAnalytics'

// A first-visit prompt used to mount immediately, which made this panel the
// largest element painted on the home page and therefore the LCP candidate. It
// also put a consent question ahead of the content a new visitor came for.
// Reveal it on the first sign of intent (pointer, key or wheel) instead, so the
// page's own content owns the first paint. Analytics still never runs before a
// decision, so waiting cannot send anything early.
export default {
  name: 'AnalyticsConsent',
  data () {
    return { visible: false }
  },
  computed: {
    privacyUrl () {
      const host = typeof window !== 'undefined' ? window.location.hostname : ''
      const apex = host === 'banksia.io' || host === 'www.banksia.io' ||
        host === 'hive.ausbit.dev' || host === 'localhost' || host === '127.0.0.1'
      return apex ? '/privacy' : 'https://banksia.io/privacy'
    }
  },
  mounted () {
    if (analyticsConsentDecided()) return
    this.waitForIntent()
  },
  beforeUnmount () {
    this.stopWaiting()
  },
  methods: {
    waitForIntent () {
      if (typeof window === 'undefined') return
      const reveal = () => {
        this.stopWaiting()
        this.visible = true
      }
      this.reveal = reveal
      const passiveOnce = { once: true, passive: true }
      window.addEventListener('pointerdown', reveal, passiveOnce)
      window.addEventListener('keydown', reveal, { once: true })
      // Wheel covers scroll intent without treating a programmatic/reflow
      // scroll at load as a user signal.
      window.addEventListener('wheel', reveal, passiveOnce)
    },
    stopWaiting () {
      if (typeof window !== 'undefined' && this.reveal) {
        window.removeEventListener('pointerdown', this.reveal)
        window.removeEventListener('keydown', this.reveal)
        window.removeEventListener('wheel', this.reveal)
      }
      this.reveal = null
    },
    allow () {
      setAnalyticsConsent('granted')
      this.visible = false
    },
    deny () {
      setAnalyticsConsent('denied')
      this.visible = false
    }
  }
}
</script>

<style scoped>
.analytics-consent {
  position: fixed;
  left: 50%;
  bottom: max(18px, env(safe-area-inset-bottom));
  z-index: 2700;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  width: min(960px, calc(100vw - 24px));
  padding: 14px 18px;
  transform: translateX(-50%);
  border: 1px solid var(--c-border-strong);
  border-radius: 16px;
  background: var(--c-dialog);
  color: var(--c-text);
  box-shadow: var(--c-shadow-pop);
}

.analytics-consent__text {
  min-width: 0;
}

.analytics-consent__text strong {
  display: block;
  margin-bottom: 2px;
  color: var(--c-text-strong);
  font-size: var(--fs-sm);
}

.analytics-consent__text p {
  margin: 0;
  color: var(--c-text-soft);
  font-size: var(--fs-xs);
  line-height: 1.5;
}

.analytics-consent__text a {
  color: var(--c-link);
}

.analytics-consent__actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
}

@media (max-width: 640px) {
  .analytics-consent {
    align-items: stretch;
    flex-direction: column;
    gap: 10px;
    padding: 12px 14px;
  }

  .analytics-consent__actions {
    justify-content: flex-end;
  }
}
</style>
