<template>
  <q-dialog :model-value="modelValue" @update:model-value="onDialog">
    <q-card class="demo-dialog">
      <q-card-section v-if="demo" class="demo-dialog__head">
        <div class="demo-dialog__eyebrow">
          {{ demo.profile && demo.blog ? 'Profile skin + blog look' : demo.blog ? 'Blog look' : 'Profile skin' }}
          · apply in Banksia
        </div>
        <div class="demo-dialog__heading">
          <q-avatar size="42px" class="demo-dialog__avatar">
            <q-img :src="demoAvatarUrl(demo.account)" :alt="'Avatar of @' + demo.account" />
          </q-avatar>
          <div>
            <h2 class="demo-dialog__title">{{ demo.concept }}</h2>
            <p class="demo-dialog__byline">@{{ demo.account }} · {{ demo.mode === 'light' ? 'Light' : 'Dark' }} · {{ demo.tags }}</p>
          </div>
        </div>
        <p class="demo-dialog__lede">{{ demo.description }}</p>
      </q-card-section>

      <q-card-section v-if="loading" class="demo-dialog__state">
        <q-spinner color="primary" size="1.4rem" />
        <span>Loading the demo pack…</span>
      </q-card-section>

      <q-card-section v-else-if="error" class="demo-dialog__state demo-dialog__state--error" role="alert">
        <q-icon name="error_outline" size="1.2rem" />
        <span>{{ error }}</span>
        <q-btn flat dense no-caps label="Try again" @click="load" />
      </q-card-section>

      <template v-else-if="pack">
        <q-card-section class="demo-dialog__body">
          <div class="demo-dialog__label">Apply the look to</div>
          <label v-if="demo.profile" class="demo-target" :class="{ 'is-disabled': busy }">
            <span class="demo-target__copy">
              <strong>Your profile skin</strong>
              <span>Colours, type, shape and profile treatment.</span>
            </span>
            <q-toggle v-model="applyProfile" color="primary" :disable="busy" aria-label="Apply the profile skin" />
          </label>
          <label v-if="demo.blog" class="demo-target" :class="{ 'is-disabled': busy }">
            <span class="demo-target__copy">
              <strong>Your blog look</strong>
              <span>Reading theme, layout, sections and stylesheet.</span>
            </span>
            <q-toggle v-model="applyBlog" color="primary" :disable="busy" aria-label="Apply the blog look" />
          </label>

          <p class="demo-dialog__note">
            <q-icon name="info" size="15px" aria-hidden="true" />
            Only the design is copied. Your name, avatar, posts, blog title, links, logo, images and other blog settings stay yours.
          </p>
        </q-card-section>

        <q-card-section v-if="applyBlog && blogPreview" class="demo-dialog__preview">
          <div class="demo-dialog__label">Blog preview <span>with your account details</span></div>
          <blog-design-preview
            :theme="blogPreview.theme"
            :mode="blogPreview.settings.mode"
            :width="blogPreview.settings.width"
            :layout="blogPreview.settings.layout"
            :typography="blogPreview.settings.typography"
            :hero="blogPreview.settings.hero"
            :hero-focus="blogPreview.settings.heroFocus"
            :css="blogPreview.css"
            :title="previewTitle"
            :account="username || 'yourname'"
            :avatar="previewAvatar"
            height="330px"
          />
        </q-card-section>

        <q-card-section v-if="!loggedIn" class="demo-dialog__signin">
          <q-icon name="login" size="1.1rem" color="primary" aria-hidden="true" />
          <span>Sign in with your Hive account to apply this look.</span>
        </q-card-section>
      </template>

      <q-card-actions align="right" class="demo-dialog__actions">
        <q-btn
          flat
          dense
          no-caps
          icon="open_in_new"
          label="Preview full demo"
          :href="galleryUrl"
          target="_blank"
          rel="noopener noreferrer"
        />
        <q-space />
        <q-btn flat no-caps label="Cancel" v-close-popup />
        <q-btn
          v-if="!loggedIn"
          unelevated
          no-caps
          color="primary"
          icon="login"
          label="Sign in to apply"
          @click="signIn"
        />
        <q-btn
          v-else
          unelevated
          no-caps
          color="primary"
          icon="auto_fix_high"
          :label="busy ? 'Preparing…' : 'Add to signing queue'"
          :loading="busy"
          :disable="!canApply"
          @click="apply"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<style scoped>
.demo-dialog {
  width: min(760px, 96vw);
  max-height: 92vh;
  background: var(--c-surface);
}

.demo-dialog__head {
  padding-bottom: 0.4rem;
}

.demo-dialog__eyebrow {
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.demo-dialog__heading {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  margin-top: 0.35rem;
}

.demo-dialog__avatar {
  border: 1px solid var(--c-border-subtle);
}

.demo-dialog__title {
  margin: 0;
  font-size: var(--fs-lg);
  line-height: 1.15;
}

.demo-dialog__byline {
  margin: 0.15rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.demo-dialog__lede {
  max-width: 68ch;
  margin: 0.55rem 0 0;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
  line-height: 1.55;
}

.demo-dialog__state {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 1rem 1.25rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.demo-dialog__state--error {
  color: var(--c-negative);
}

.demo-dialog__body {
  padding-top: 0.2rem;
}

.demo-dialog__label {
  display: flex;
  align-items: baseline;
  gap: 0.4rem;
  margin-bottom: 0.4rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.demo-dialog__label span {
  color: var(--c-text-subtle);
  font-weight: 500;
  letter-spacing: normal;
  text-transform: none;
}

.demo-target {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.6rem 0.7rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
  cursor: pointer;
}

.demo-target + .demo-target {
  margin-top: 0.4rem;
}

.demo-target.is-disabled {
  cursor: default;
  opacity: 0.75;
}

.demo-target__copy {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
}

.demo-target__copy strong {
  font-size: var(--fs-sm);
}

.demo-target__copy span {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.4;
}

.demo-dialog__note {
  display: flex;
  align-items: flex-start;
  gap: 0.35rem;
  margin: 0.7rem 0 0;
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--c-border-subtle);
  border-radius: var(--radius-sm);
  background: var(--c-surface-2);
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}

.demo-dialog__preview {
  padding-top: 0.2rem;
}

.demo-dialog__signin {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.2rem 1.25rem 0.6rem;
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.demo-dialog__actions {
  padding: 0.5rem 1rem 0.8rem;
}

@media (max-width: 599px) {
  .demo-dialog__actions {
    gap: 0.2rem;
  }

  .demo-dialog__actions .q-btn {
    font-size: var(--fs-2xs);
  }
}
</style>

<script>
import BlogDesignPreview from 'components/theme/BlogDesignPreview.vue'
import { fetchAccount } from 'src/services/chain/chainData'
import { buildThemePackOperation, fetchThemePack } from 'src/services/themePack'
import { buildDemoLookPack } from 'src/services/themeDemoApply'
import { demoAvatarUrl, demoGalleryUrl, demoPackUrl } from 'src/data/themeDemos'
import { resolveBlogTheme } from 'src/themes/blogThemes'
import { openLogin } from 'src/utils/openLogin'
import { openSigningQueue } from 'src/utils/openSigningQueue'

export default {
  name: 'DemoLookDialog',
  components: { BlogDesignPreview },
  props: {
    modelValue: { type: Boolean, default: false },
    demo: { type: Object, default: null }
  },
  emits: ['update:modelValue', 'applied'],
  data () {
    return {
      loading: false,
      busy: false,
      error: '',
      pack: null,
      applyProfile: true,
      applyBlog: true,
      loadToken: 0
    }
  },
  computed: {
    loggedIn () {
      return Boolean(this.$hiveStore.user.username)
    },
    username () {
      return this.$hiveStore.user.username || ''
    },
    galleryUrl () {
      return this.demo ? demoGalleryUrl(this.demo.account) : ''
    },
    canApply () {
      return Boolean(this.pack) && (this.applyProfile || this.applyBlog)
    },
    accountMeta () {
      const raw = this.$hiveStore.accounts?.[this.username]?.posting_json_metadata
      if (!raw) return {}
      try {
        return JSON.parse(raw) || {}
      } catch {
        return {}
      }
    },
    previewTitle () {
      return this.accountMeta?.['banksia.io']?.blog?.title || this.accountMeta?.profile?.name || 'Your blog'
    },
    previewAvatar () {
      return this.accountMeta?.profile?.profile_image || ''
    },
    blogPreview () {
      if (!this.pack?.blog) return null
      const settings = this.pack.blog.settings || {}
      return {
        settings,
        theme: resolveBlogTheme(settings, this.pack.theme || null),
        css: this.pack.blog.css || ''
      }
    }
  },
  watch: {
    modelValue (open) {
      if (open) this.load()
    },
    demo () {
      if (this.modelValue) this.load()
    }
  },
  methods: {
    demoAvatarUrl,
    onDialog (open) {
      this.$emit('update:modelValue', open)
    },
    signIn () {
      openLogin()
    },
    reset () {
      this.loading = false
      this.busy = false
      this.error = ''
      this.pack = null
    },
    async load () {
      if (!this.demo) return
      const token = ++this.loadToken
      this.reset()
      this.applyProfile = Boolean(this.demo.profile)
      this.applyBlog = Boolean(this.demo.blog)
      this.loading = true
      const result = await fetchThemePack(demoPackUrl(this.demo.account))
      if (token !== this.loadToken) return
      this.loading = false
      if (!result.ok) {
        this.error = result.error || 'Could not load that demo pack.'
        return
      }
      this.pack = result.pack
    },
    async apply () {
      if (!this.loggedIn) {
        this.signIn()
        return
      }
      if (!this.canApply || this.busy) return
      this.busy = true
      try {
        const fresh = await fetchAccount(this.username, { force: true })
        if (!fresh) {
          this.$q.notify({ type: 'negative', message: 'Could not refresh your account before applying the demo.' })
          return
        }
        this.$hiveStore.updateAccountData(fresh)
        const look = buildDemoLookPack(this.pack, {
          username: this.username,
          applyProfile: this.applyProfile,
          applyBlog: this.applyBlog
        })
        if (!look.ok) {
          this.$q.notify({ type: 'negative', message: look.error })
          return
        }
        const result = await buildThemePackOperation(fresh, look.pack)
        if (!result.ok || !result.operation) {
          this.$q.notify({ type: 'negative', message: result.error || 'Could not prepare the demo look.' })
          return
        }
        this.$hiveStore.addToQueue([this.username, 'posting', result.operation])
        this.$q.notify({
          type: 'positive',
          message: 'Demo look queued for signing.',
          caption: 'Review and broadcast it from the signing queue.',
          timeout: 4200
        })
        this.$emit('applied', {
          demo: this.demo,
          profile: this.applyProfile,
          blog: this.applyBlog
        })
        this.$emit('update:modelValue', false)
        openSigningQueue()
      } catch (error) {
        this.$q.notify({
          type: 'negative',
          message: error?.message || 'Could not prepare the demo look.'
        })
      } finally {
        this.busy = false
      }
    }
  }
}
</script>
