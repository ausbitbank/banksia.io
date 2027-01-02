<template>
  <q-page class="vibe-page">
    <div class="vibe-shell">
      <header class="vibe-head">
        <div>
          <div class="vibe-head__eyebrow">
            <q-icon name="auto_awesome" size="16px" aria-hidden="true" />
            {{ $t('vibe.eyebrow') }}
          </div>
          <h1 class="vibe-head__title">{{ $t('vibe.title', { username: username }) }}</h1>
          <p class="vibe-head__intro">{{ $t('vibe.intro') }}</p>
        </div>
        <div class="vibe-head__actions">
          <q-btn flat no-caps icon="person" :label="$t('userLogin.menu.profile')" :to="'/@' + username" />
          <q-btn flat no-caps icon="auto_awesome" :label="$t('vibe.wrapped')" :to="'/@' + username + '/wrapped/' + wrappedYear" />
        </div>
      </header>

      <q-banner v-if="error" class="vibe-error" rounded>
        <template #avatar><q-icon name="warning_amber" color="orange" aria-hidden="true" /></template>
        {{ error }}
        <template #action>
          <q-btn flat no-caps color="primary" :label="$t('common.retry')" @click="load(true)" />
        </template>
      </q-banner>

      <div v-if="loading" class="vibe-loading" role="status">
        <q-spinner-puff size="2em" color="primary" />
        <span>{{ $t('vibe.loading', { username: username }) }}</span>
      </div>

      <vibe-card-studio v-else-if="account" :account="account" :theme="theme" />

      <section v-if="account" class="vibe-links" :aria-label="$t('vibe.moreFromAccountAria')">
        <router-link :to="'/@' + username" class="vibe-links__item">
          <q-icon name="person" size="18px" aria-hidden="true" />
          <span><strong>{{ $t('userLogin.menu.profile') }}</strong><small>{{ $t('vibe.profileLinkHint') }}</small></span>
        </router-link>
        <router-link :to="'/@' + username + '/wrapped/' + wrappedYear" class="vibe-links__item">
          <q-icon name="auto_awesome" size="18px" aria-hidden="true" />
          <span><strong>{{ $t('vibe.wrappedYearTitle', { year: wrappedYear }) }}</strong><small>{{ $t('vibe.wrappedYearHint') }}</small></span>
        </router-link>
        <router-link :to="'/@' + username + '/posts'" class="vibe-links__item">
          <q-icon name="article" size="18px" aria-hidden="true" />
          <span><strong>{{ $t('userLogin.menu.posts') }}</strong><small>{{ $t('vibe.postsHint', { username: username }) }}</small></span>
        </router-link>
      </section>
    </div>
  </q-page>
</template>

<script>
import { t } from 'src/i18n'
import { setPageMeta } from 'src/utils/pageMeta'
import { fetchAccount } from 'src/services/chain/chainData'
import { readAccountTheme } from 'src/themes/account'
import { wrappedSeasonYear } from 'src/services/wrapped'
import VibeCardStudio from 'components/profile/VibeCardStudio.vue'

export default {
  name: 'VibePage',
  components: { VibeCardStudio },
  data () {
    return {
      username: String(this.$route.params.username || '').trim().replace(/^@+/, '').toLowerCase(),
      account: null,
      theme: null,
      loading: false,
      error: '',
      requestToken: 0
    }
  },
  computed: {
    wrappedYear () {
      return wrappedSeasonYear()
    }
  },
  watch: {
    '$route.params.username' () {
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
      if (!name) {
        this.error = t('vibe.accountRequired')
        return
      }
      this.username = name
      const token = ++this.requestToken
      this.loading = true
      this.error = ''
      try {
        const account = await fetchAccount(name, { force })
        if (token !== this.requestToken) return
        if (!account) throw new Error(t('vibe.accountNotFound'))
        this.account = account
        this.theme = readAccountTheme(account).theme
        this.updateMeta()
      } catch (error) {
        if (token !== this.requestToken) return
        this.error = error?.message || t('vibe.loadFailed')
      } finally {
        if (token === this.requestToken) this.loading = false
      }
    },
    updateMeta () {
      setPageMeta({
        title: t('vibe.metaTitle', { username: this.username }),
        description: t('vibe.metaDescription', { username: this.username }),
        image: '/statics/og-vibe-card.png',
        url: '/@' + this.username + '/vibe'
      })
    }
  }
}
</script>

<style scoped>
.vibe-page {
  padding-bottom: var(--space-6);
}

.vibe-shell {
  width: 100%;
  max-width: 1000px;
  margin: 0 auto;
  padding: var(--space-5) var(--space-4) var(--space-6);
}

.vibe-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
  margin-bottom: var(--space-4);
}

.vibe-head__eyebrow {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.09em;
  text-transform: uppercase;
}

.vibe-head__title {
  margin: 0.3rem 0 0.35rem;
  font-size: clamp(1.7rem, 3.6vw, 2.5rem);
  font-weight: 700;
  line-height: 1.1;
  letter-spacing: -0.02em;
}

.vibe-head__intro {
  max-width: 66ch;
  margin: 0;
  color: var(--c-text-subtle);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.vibe-head__actions {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.vibe-error {
  margin-bottom: var(--space-4);
  border: 1px solid color-mix(in srgb, var(--c-negative) 40%, var(--c-border));
}

.vibe-loading {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-5);
  border: 1px dashed var(--c-border);
  border-radius: var(--radius-card);
  color: var(--c-text-muted);
}

.vibe-links {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.65rem;
  margin-top: var(--space-4);
}

.vibe-links__item {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  padding: 0.75rem;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  color: var(--c-text);
  text-decoration: none;
}

.vibe-links__item:hover {
  border-color: color-mix(in srgb, var(--c-primary) 40%, var(--c-border));
  text-decoration: none;
}

.vibe-links__item .q-icon {
  color: var(--c-primary);
}

.vibe-links__item strong {
  display: block;
  font-size: var(--fs-sm);
}

.vibe-links__item small {
  display: block;
  margin-top: 0.1rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

@media (max-width: 599px) {
  .vibe-links {
    grid-template-columns: 1fr;
  }

  .vibe-shell {
    padding: var(--space-4) var(--space-3) var(--space-5);
  }
}
</style>
