<template>
  <section v-if="visible" class="guest-welcome" :lang="lang" aria-labelledby="guest-welcome-title">
    <div class="guest-welcome__icon" aria-hidden="true">
      <q-icon name="person_add" size="20px" />
    </div>
    <div class="guest-welcome__text">
      <h2 id="guest-welcome-title" class="guest-welcome__title">{{ translate('guest.title') }}</h2>
      <p class="guest-welcome__body">
        {{ translate('guest.body') }}
        <router-link to="/start">{{ translate('guest.about') }}</router-link>.
      </p>
    </div>
    <div class="guest-welcome__actions">
      <button type="button" class="guest-welcome__dismiss" @click="dismiss">
        {{ translate('guest.dismiss') }}
      </button>
      <router-link to="/join" class="guest-welcome__cta">
        {{ translate('guest.cta') }}
      </router-link>
    </div>
  </section>
</template>

<script>
import { localeTag, t } from 'src/i18n'

const DISMISS_KEY = 'banksia_guest_welcome_v1'

export default {
  name: 'GuestWelcome',
  props: {
    signedIn: { type: Boolean, default: false },
    hidden: { type: Boolean, default: false }
  },
  data () {
    return { dismissed: false }
  },
  computed: {
    visible () {
      return !this.hidden && !this.signedIn && !this.dismissed
    },
    lang () {
      return localeTag()
    }
  },
  created () {
    this.dismissed = this.readDismissed()
  },
  methods: {
    translate (key) {
      return t(key)
    },
    readDismissed () {
      try {
        return this.$q.localStorage.getItem(DISMISS_KEY) === true
      } catch {
        return false
      }
    },
    dismiss () {
      this.dismissed = true
      try {
        this.$q.localStorage.set(DISMISS_KEY, true)
      } catch {
        // The callout still hides for this page when storage is unavailable.
      }
    }
  }
}
</script>

<style scoped>
.guest-welcome {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin-bottom: var(--space-4);
  padding: 0.7rem 0.85rem;
  border: 1px solid color-mix(in srgb, var(--c-link) 28%, transparent);
  border-radius: var(--radius-card);
  background: linear-gradient(135deg, color-mix(in srgb, var(--c-link) 8%, transparent), color-mix(in srgb, var(--c-link) 2%, transparent));
}

.guest-welcome__icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--c-link) 14%, transparent);
  color: var(--c-link-hover);
}

.guest-welcome__text {
  flex: 1 1 220px;
  min-width: 0;
}

.guest-welcome__title {
  margin: 0;
  color: var(--c-text);
  font-size: var(--fs-sm);
  font-weight: 600;
}

.guest-welcome__body {
  margin: 0.15rem 0 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.guest-welcome__body a {
  color: var(--c-link);
}

.guest-welcome__actions {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.guest-welcome__dismiss,
.guest-welcome__cta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 2.75rem;
  padding: 0.4rem 0.75rem;
  border-radius: var(--radius-pill);
  font: inherit;
  font-size: var(--fs-xs);
  text-decoration: none;
}

.guest-welcome__dismiss {
  border: 1px solid transparent;
  background: transparent;
  color: var(--c-text-muted);
  cursor: pointer;
}

.guest-welcome__dismiss:hover {
  border-color: var(--border-subtle);
  color: var(--c-text);
}

.guest-welcome__cta {
  border: 1px solid var(--c-primary);
  background: var(--c-primary);
  color: var(--c-on-primary);
  font-weight: 600;
}

.guest-welcome__cta:hover {
  filter: brightness(1.06);
}

@media (max-width: 599px) {
  .guest-welcome__actions {
    width: 100%;
    justify-content: flex-end;
  }
}
</style>
