<template>
  <q-page class="claim-page">
    <div class="claim-shell">
      <nav class="claim-crumb" :aria-label="$t('claim.breadcrumbAria')">
        <router-link to="/">Banksia</router-link>
        <span aria-hidden="true">/</span>
        <span>{{ $t('claim.crumb') }}</span>
      </nav>

      <header class="claim-head">
        <p class="claim-eyebrow">{{ $t('claim.eyebrow') }}</p>
        <h1 class="claim-title">{{ $t('claim.title') }}</h1>
        <p class="claim-lede">
          {{ $t('claim.ledeBefore') }}
          <code>yourname.banksia.io</code>
          {{ $t('claim.ledeAfter') }}
        </p>
      </header>

      <ol class="claim-progress" :aria-label="$t('claim.progressAria')">
        <li
          v-for="(item, index) in steps"
          :key="item.id"
          class="claim-progress__item"
          :class="{
            'claim-progress__item--active': step === item.id,
            'claim-progress__item--done': stepIndex > index
          }"
        >
          <span class="claim-progress__number">{{ index + 1 }}</span>
          <span>{{ item.label }}</span>
        </li>
      </ol>

      <!-- Step 1: find the account. -->
      <q-card v-if="step === 'find'" flat bordered class="claim-card">
        <q-card-section>
          <h2 class="claim-card__title">{{ $t('claim.findTitle') }}</h2>
          <p class="claim-muted">{{ $t('claim.findCopy') }}</p>

          <form class="claim-form" @submit.prevent="findAccount">
            <q-input
              v-model="usernameInput"
              outlined
              dense
              :label="$t('claim.usernameLabel')"
              :placeholder="$t('claim.usernamePlaceholder')"
              prefix="@"
              maxlength="16"
              autocapitalize="none"
              autocorrect="off"
              spellcheck="false"
              :error="Boolean(error)"
              :error-message="error"
              class="claim-form__input"
            />
            <q-btn
              type="submit"
              unelevated
              no-caps
              color="primary"
              :label="$t('claim.findAccount')"
              :loading="loading"
            />
          </form>

          <div v-if="account" class="claim-account">
            <img :src="avatar" alt="" class="claim-account__avatar" width="56" height="56" />
            <div class="claim-account__copy">
              <strong>@{{ account.name }}</strong>
              <span>{{ $t('claim.postsJoined', { count: postCount, joined: joinedLabel }) }}</span>
            </div>
            <a :href="previewUrl" target="_blank" rel="noopener noreferrer" class="claim-account__preview">
              {{ $t('claim.previewLive') }}
            </a>
          </div>

          <q-banner v-if="account && claimed" rounded class="claim-note">
            <template #avatar><q-icon name="check_circle" /></template>
            {{ $t('claim.alreadyClaimed') }}
          </q-banner>

          <q-banner v-if="account && !claimed" rounded class="claim-note claim-note--quiet">
            <template #avatar><q-icon name="visibility" /></template>
            {{ $t('claim.previewNote') }}
          </q-banner>

          <div v-if="account" class="claim-actions">
            <q-btn
              unelevated
              no-caps
              color="primary"
              :label="claimed ? $t('claim.updateMyBlog') : $t('claim.continue')"
              @click="goStyle"
            />
            <q-btn flat no-caps :label="$t('claim.openFullSettings')" :to="settingsUrl" />
          </div>
        </q-card-section>
      </q-card>

      <!-- Step 2: title, description and theme. -->
      <template v-else-if="step === 'style'">
        <q-card flat bordered class="claim-card">
          <q-card-section>
            <h2 class="claim-card__title">{{ $t('claim.styleTitle') }}</h2>
            <p class="claim-muted">{{ $t('claim.styleCopy') }}</p>

            <div class="claim-fields">
              <q-input
                v-model="form.title"
                outlined
                dense
                :label="$t('claim.blogTitleLabel')"
                maxlength="80"
                counter
                :hint="$t('claim.blogTitleHint')"
              />
              <q-input
                v-model="form.description"
                outlined
                dense
                type="textarea"
                autogrow
                :label="$t('claim.shortDescriptionLabel')"
                maxlength="240"
                counter
                :hint="$t('claim.shortDescriptionHint')"
              />
            </div>

            <div class="claim-themes" role="radiogroup" :aria-label="$t('claim.blogThemeAria')">
              <button
                v-for="theme in themes"
                :key="theme.id"
                type="button"
                class="claim-theme"
                :class="{ 'claim-theme--active': form.theme === theme.id }"
                :aria-pressed="form.theme === theme.id"
                @click="form.theme = theme.id"
              >
                <span class="claim-theme__swatches" aria-hidden="true">
                  <i
                    v-for="colour in swatches(theme)"
                    :key="colour"
                    :style="{ background: colour }"
                  ></i>
                </span>
                <span class="claim-theme__copy">
                  <strong>{{ theme.name }}</strong>
                  <small>{{ theme.mood }}</small>
                </span>
              </button>
            </div>
          </q-card-section>
        </q-card>

        <div class="claim-preview-wrap">
          <blog-design-preview
            :theme="previewTheme"
            :title="previewBlogTitle"
            :account="account && account.name"
            :avatar="avatar"
            height="380px"
            class="claim-preview"
          />
          <p class="claim-preview__caption">
            {{ $t('claim.previewCaptionBefore') }} <code>{{ previewHost }}</code> {{ $t('claim.previewCaptionAfter') }}
          </p>
        </div>

        <div class="claim-actions">
          <q-btn flat no-caps :label="$t('claim.back')" @click="step = 'find'" />
          <q-btn unelevated no-caps color="primary" :label="$t('claim.continue')" @click="goReview" />
        </div>
      </template>

      <!-- Step 3: review and claim. -->
      <q-card v-else-if="step === 'review'" flat bordered class="claim-card">
        <q-card-section>
          <h2 class="claim-card__title">{{ claimed ? $t('claim.updateBlogTitle') : $t('claim.claimBlogTitle') }}</h2>
          <p class="claim-muted">{{ $t('claim.reviewCopy') }}</p>

          <dl class="claim-summary">
            <div>
              <dt>{{ $t('claim.accountLabel') }}</dt>
              <dd>@{{ account && account.name }}</dd>
            </div>
            <div>
              <dt>{{ $t('claim.addressLabel') }}</dt>
              <dd><code>{{ previewHost }}</code></dd>
            </div>
            <div>
              <dt>{{ $t('claim.titleLabel') }}</dt>
              <dd>{{ form.title || defaultTitle }}</dd>
            </div>
            <div>
              <dt>{{ $t('claim.themeLabel') }}</dt>
              <dd>{{ selectedTheme ? selectedTheme.name : form.theme }}</dd>
            </div>
            <div>
              <dt>{{ $t('claim.platformFeeLabel') }}</dt>
              <dd>{{ $t('claim.platformFeeValue') }}</dd>
            </div>
          </dl>

          <q-banner v-if="!loggedInUser" rounded class="claim-note claim-note--warning">
            <template #avatar><q-icon name="login" /></template>
            <div>
              {{ $t('claim.signInToClaimBefore') }} <strong>@{{ account && account.name }}</strong>
              {{ $t('claim.signInToClaimAfter') }}
            </div>
          </q-banner>
          <q-banner
            v-else-if="loggedInUser !== (account && account.name)"
            rounded
            class="claim-note claim-note--warning"
          >
            <template #avatar><q-icon name="info" /></template>
            {{ $t('claim.wrongUserBefore') }} <strong>@{{ loggedInUser }}</strong>{{ $t('claim.wrongUserMid') }}
            <strong>@{{ account && account.name }}</strong> {{ $t('claim.wrongUserAfter') }}
          </q-banner>

          <p v-if="error" class="claim-error" role="alert">{{ error }}</p>

          <div class="claim-actions">
            <q-btn flat no-caps :label="$t('claim.back')" @click="step = 'style'" />
            <q-btn
              v-if="!loggedInUser || loggedInUser !== (account && account.name)"
              unelevated
              no-caps
              color="primary"
              :label="$t('claim.signIn')"
              to="/start"
            />
            <q-btn
              v-else
              unelevated
              no-caps
              color="primary"
              :label="claimed ? $t('claim.saveChanges') : $t('claim.claimMyBlog')"
              :loading="claiming"
              @click="claim"
            />
          </div>
        </q-card-section>
      </q-card>

      <!-- Step 4: done. -->
      <q-card v-else flat bordered class="claim-card claim-card--done">
        <q-card-section>
          <div class="claim-done__mark" aria-hidden="true">✓</div>
          <h2 class="claim-card__title">{{ $t('claim.doneTitle') }}</h2>
          <p class="claim-muted">{{ $t('claim.doneCopy') }}</p>

          <div class="claim-share">
            <code>{{ previewUrl }}</code>
            <q-btn flat no-caps icon="content_copy" :label="$t('claim.copyLink')" @click="copyLink" />
          </div>

          <div class="claim-actions claim-actions--stack">
            <q-btn unelevated no-caps color="primary" icon="playlist_add_check" :label="$t('claim.approveInQueue')" @click="reviewQueue" />
            <q-btn outline no-caps color="primary" icon="open_in_new" :label="$t('claim.openYourBlog')" :href="previewUrl" target="_blank" rel="noopener noreferrer" />
            <q-btn flat no-caps :label="$t('claim.openBlogSettings')" :to="settingsUrl" />
          </div>

          <div class="claim-next">
            <h3>{{ $t('claim.nextTitle') }}</h3>
            <ul>
              <li>
                <router-link :to="domainsUrl">{{ $t('claim.ownDomainLink') }}</router-link>
                {{ $t('claim.ownDomainText') }}
              </li>
              <li>
                <router-link :to="vaultUrl">{{ $t('claim.membershipsLink') }}</router-link>
                {{ $t('claim.membershipsText') }}
              </li>
              <li>
                <a :href="rssUrl" target="_blank" rel="noopener noreferrer">{{ $t('claim.rssLink') }}</a>
                {{ $t('claim.rssText') }}
              </li>
              <li>
                <router-link to="/import">{{ $t('claim.archiveLink') }}</router-link>
                {{ $t('claim.archiveText') }}
              </li>
            </ul>
          </div>
        </q-card-section>
      </q-card>

      <p class="claim-footnote">{{ $t('claim.footnote') }}</p>
    </div>
  </q-page>
</template>

<script>
import dayjs from 'dayjs'
import { useHiveStore } from 'src/stores/hive'
import { fetchAccount } from 'src/services/chain/chainData'
import { claimBlog, defaultBlogBlocks, readBlogSettings, updateBlog } from 'src/services/blog/blogSettings'
import {
  CLAIM_STEPS,
  buildClaimPatch,
  claimProfile,
  claimPreviewUrl,
  defaultClaimDescription,
  defaultClaimTheme,
  defaultClaimTitle,
  normalizeClaimUsername,
  themeSwatches
} from 'src/services/claimWizard'
import { BLOG_THEMES, resolveBlogTheme } from 'src/themes/blogThemes'
import { readAccountTheme } from 'src/themes/account'
import { BRAND } from 'src/config/brand'
import BlogDesignPreview from 'components/theme/BlogDesignPreview.vue'
import { setPageMeta } from 'src/utils/pageMeta'
import { openSigningQueue } from 'src/utils/openSigningQueue'
import { formatNumber, t } from 'src/i18n'

const STEP_LABEL_KEYS = {
  find: 'claim.stepFind',
  style: 'claim.stepStyle',
  review: 'claim.stepReview',
  done: 'claim.stepDone'
}

export default {
  name: 'ClaimBlog',
  components: { BlogDesignPreview },
  data () {
    return {
      step: 'find',
      usernameInput: '',
      account: null,
      blogRead: null,
      claimed: false,
      loading: false,
      claiming: false,
      queued: false,
      error: '',
      form: {
        title: '',
        description: '',
        theme: 'auto'
      }
    }
  },
  computed: {
    steps () {
      return CLAIM_STEPS.map(item => ({
        ...item,
        label: STEP_LABEL_KEYS[item.id] ? t(STEP_LABEL_KEYS[item.id]) : item.label
      }))
    },
    loggedInUser () {
      return useHiveStore().user.username || ''
    },
    stepIndex () {
      return this.steps.findIndex(item => item.id === this.step)
    },
    profileTheme () {
      return this.account ? readAccountTheme(this.account).theme : null
    },
    themes () {
      const fallback = BLOG_THEMES[0]
      return [
        {
          id: 'auto',
          name: t('claim.autoThemeName'),
          mood: this.profileTheme
            ? t('claim.autoThemeMood')
            : t('claim.autoThemeMoodFallback'),
          tokens: this.profileTheme?.tokens || fallback.tokens
        },
        ...BLOG_THEMES
      ]
    },
    selectedTheme () {
      return this.themes.find(theme => theme.id === this.form.theme) || this.themes[0]
    },
    previewTheme () {
      return resolveBlogTheme({ theme: this.form.theme }, this.profileTheme)
    },
    profile () {
      return claimProfile(this.account)
    },
    avatar () {
      const image = String(this.profile.profile_image || '').trim()
      if (/^https:\/\//i.test(image)) return image
      return this.account ? 'https://images.hive.blog/u/' + this.account.name + '/avatar' : ''
    },
    defaultTitle () {
      return defaultClaimTitle(this.account)
    },
    defaultDescription () {
      return defaultClaimDescription(this.account)
    },
    postCount () {
      return formatNumber(Number(this.account && this.account.post_count || 0))
    },
    joinedLabel () {
      const created = this.account && this.account.created
      return created ? dayjs(created).format('MMM YYYY') : ''
    },
    previewUrl () {
      return this.account ? claimPreviewUrl(this.account.name) : ''
    },
    previewHost () {
      return String(this.previewUrl || '').replace(/^https?:\/\//, '')
    },
    settingsUrl () {
      return this.account ? '/customise/blog?account=' + this.account.name : '/customise/blog'
    },
    domainsUrl () {
      return this.account ? '/domains?account=' + this.account.name : '/domains'
    },
    vaultUrl () {
      return this.account ? '/settings/blog/vault?account=' + this.account.name : '/settings/blog/vault'
    },
    rssUrl () {
      return this.previewUrl ? this.previewUrl + '/rss.xml' : ''
    },
    previewBlogTitle () {
      return this.form.title || this.defaultTitle || t('claim.yourBlog')
    }
  },
  created () {
    this.updateMeta()
    const account = String(this.$route.query.account || '').trim()
    if (account) {
      this.usernameInput = account
      this.findAccount()
    }
  },
  methods: {
    updateMeta () {
      if (typeof window === 'undefined') return
      setPageMeta({
        title: t('claim.metaTitle'),
        description: t('claim.metaDescription'),
        url: '/claim',
        baseUrl: BRAND.url
      })
    },
    swatches (theme) {
      return themeSwatches(theme)
    },
    async findAccount () {
      const name = normalizeClaimUsername(this.usernameInput)
      if (!name) {
        this.error = t('claim.invalidName')
        return
      }
      this.loading = true
      this.error = ''
      this.queued = false
      try {
        const account = await fetchAccount(name, { force: true })
        if (!account) {
          this.account = null
          this.error = t('claim.accountNotFound')
          return
        }
        this.usernameInput = name
        this.account = account
        this.blogRead = readBlogSettings(account)
        this.claimed = Boolean(this.blogRead.claimed)
        this.form.title = defaultClaimTitle(account)
        this.form.description = defaultClaimDescription(account)
        this.form.theme = defaultClaimTheme(this.blogRead.settings)
      } catch (error) {
        this.account = null
        this.error = error && error.message ? error.message : t('claim.accountLoadFailed')
      } finally {
        this.loading = false
      }
    },
    goStyle () {
      if (!this.account) return
      this.error = ''
      this.step = 'style'
    },
    goReview () {
      if (!this.form.title.trim()) this.form.title = this.defaultTitle
      if (!this.form.description.trim()) this.form.description = this.defaultDescription
      this.error = ''
      this.step = 'review'
    },
    async claim () {
      if (!this.account || !this.loggedInUser || this.loggedInUser !== this.account.name) {
        this.error = t('claim.signInAsError', { username: this.account && this.account.name })
        return
      }
      this.claiming = true
      this.error = ''
      try {
        const patch = buildClaimPatch(this.form)
        const result = this.claimed
          ? updateBlog(this.account, { ...(this.blogRead && this.blogRead.settings), ...patch })
          : claimBlog(this.account, { ...patch, blocks: defaultBlogBlocks() })
        if (!result.ok || !result.operation) {
          this.error = result.error || t('claim.invalidSettings')
          return
        }
        useHiveStore().addToQueue([this.account.name, 'posting', result.operation])
        this.queued = true
        this.step = 'done'
        this.$q.notify({
          message: t('claim.queued'),
          color: 'primary',
          icon: 'schedule',
          timeout: 6000
        })
      } finally {
        this.claiming = false
      }
    },
    reviewQueue () {
      openSigningQueue()
    },
    async copyLink () {
      try {
        await navigator.clipboard.writeText(this.previewUrl)
        this.$q.notify({ message: t('claim.linkCopied'), color: 'primary', icon: 'link', timeout: 2000 })
      } catch {
        this.$q.notify({ message: t('claim.copyLinkManual', { url: this.previewUrl }), color: 'primary', timeout: 8000 })
      }
    }
  }
}
</script>

<style scoped>
.claim-page {
  background: var(--c-bg);
}

.claim-shell {
  width: min(980px, calc(100% - 2rem));
  margin: 0 auto;
  padding: 1.5rem 0 4rem;
}

.claim-crumb {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.claim-crumb a {
  color: var(--c-text-muted);
  text-decoration: none;
}

.claim-head {
  margin: 2.2rem 0 1.8rem;
  max-width: 720px;
}

.claim-eyebrow {
  margin: 0 0 0.5rem;
  color: var(--c-primary);
  font-size: var(--fs-2xs);
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.claim-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(2rem, 5vw, 3.2rem);
  line-height: 1.05;
  letter-spacing: -0.02em;
}

.claim-lede {
  margin: 1rem 0 0;
  max-width: 62ch;
  color: var(--c-text-subtle);
  font-size: var(--fs-md);
  line-height: 1.6;
}

.claim-lede code,
.claim-summary code,
.claim-share code {
  color: var(--c-primary);
}

.claim-progress {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1.4rem;
  margin: 0 0 1.2rem;
  padding: 0;
  list-style: none;
}

.claim-progress__item {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  color: var(--c-text-faint);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.claim-progress__number {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  border: 1px solid var(--c-border);
  border-radius: 50%;
  font-size: 0.68rem;
}

.claim-progress__item--active {
  color: var(--c-text);
}

.claim-progress__item--active .claim-progress__number {
  border-color: var(--c-primary);
  background: var(--c-primary);
  color: var(--c-on-primary);
}

.claim-progress__item--done .claim-progress__number {
  border-color: var(--c-positive);
  color: var(--c-positive);
}

.claim-card {
  background: var(--c-surface);
  border-color: var(--c-border);
}

.claim-card__title {
  margin: 0 0 0.4rem;
  font-family: var(--font-display);
  font-size: clamp(1.3rem, 2.5vw, 1.8rem);
}

.claim-muted {
  margin: 0;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.55;
}

.claim-form {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  margin-top: 1.1rem;
}

.claim-form__input {
  flex: 1;
  min-width: 0;
}

.claim-account {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  margin-top: 1.1rem;
  padding: 0.8rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
}

.claim-account__avatar {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  object-fit: cover;
  border: 1px solid var(--c-border);
}

.claim-account__copy {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  min-width: 0;
  flex: 1;
}

.claim-account__copy strong {
  font-size: var(--fs-md);
}

.claim-account__copy span {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.claim-account__preview {
  color: var(--c-link);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.claim-note {
  margin-top: 1rem;
  background: color-mix(in srgb, var(--c-positive) 8%, transparent);
}

.claim-note--quiet {
  background: color-mix(in srgb, var(--c-info) 8%, transparent);
}

.claim-note--warning {
  background: color-mix(in srgb, var(--c-warning) 10%, transparent);
}

.claim-actions {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
  margin-top: 1.4rem;
}

.claim-actions--stack {
  flex-direction: column;
  align-items: stretch;
}

.claim-actions--stack .q-btn {
  justify-content: flex-start;
}

.claim-fields {
  display: grid;
  gap: 0.8rem;
  margin-top: 1.2rem;
}

.claim-themes {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 0.65rem;
  margin-top: 1.2rem;
}

.claim-theme {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  padding: 0.7rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
  color: var(--c-text);
  text-align: left;
  cursor: pointer;
}

.claim-theme:hover,
.claim-theme:focus-visible {
  border-color: var(--c-primary);
}

.claim-theme--active {
  border-color: var(--c-primary);
  box-shadow: 0 0 0 1px var(--c-primary);
}

.claim-theme__swatches {
  display: flex;
  flex: 0 0 auto;
  width: 42px;
  height: 42px;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid var(--c-border);
}

.claim-theme__swatches i {
  flex: 1;
}

.claim-theme__copy {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
}

.claim-theme__copy strong {
  font-size: var(--fs-sm);
}

.claim-theme__copy small {
  color: var(--c-text-muted);
  font-size: var(--fs-2xs);
  line-height: 1.3;
}

.claim-preview-wrap {
  margin-top: 1.2rem;
}

.claim-preview {
  overflow: hidden;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  background: var(--c-bg);
  color: var(--c-text);
  font-family: var(--font-body);
}

.claim-preview__bar {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.55rem 0.8rem;
  background: var(--c-surface-2);
  border-bottom: 1px solid var(--c-border);
}

.claim-preview__bar span {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--c-border);
}

.claim-preview__bar em {
  margin-left: 0.5rem;
  color: var(--c-text-muted);
  font-size: 0.7rem;
  font-style: normal;
}

.claim-preview__hero {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  padding: 1.2rem;
}

.claim-preview__avatar {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  object-fit: cover;
  border: 1px solid var(--c-border);
}

.claim-preview__hero h3 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.25rem;
}

.claim-preview__hero p {
  margin: 0.2rem 0 0;
  color: var(--c-text-muted);
  font-size: 0.8rem;
}

.claim-preview__post {
  display: grid;
  gap: 0.4rem;
  margin: 0 1.2rem 1.2rem;
  padding-top: 1rem;
  border-top: 1px solid var(--c-border);
}

.claim-preview__line {
  display: block;
  height: 7px;
  border-radius: 999px;
  background: var(--c-border);
}

.claim-preview__line--title {
  width: 42%;
  height: 10px;
  background: var(--c-primary);
  opacity: 0.7;
}

.claim-preview__line--short {
  width: 65%;
}

.claim-preview__caption {
  margin: 0.5rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
}

.claim-summary {
  display: grid;
  gap: 0.55rem;
  margin: 1.1rem 0 0;
}

.claim-summary div {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 1rem;
  padding-bottom: 0.45rem;
  border-bottom: 1px solid var(--c-border);
}

.claim-summary dt {
  color: var(--c-text-muted);
  font-size: var(--fs-xs);
}

.claim-summary dd {
  margin: 0;
  text-align: right;
  font-size: var(--fs-sm);
}

.claim-error {
  margin: 0.8rem 0 0;
  color: var(--c-negative);
  font-size: var(--fs-sm);
}

.claim-card--done .claim-done__mark {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  margin-bottom: 0.8rem;
  border-radius: 50%;
  background: var(--c-positive);
  color: var(--c-on-primary);
  font-size: 1.2rem;
  font-weight: 700;
}

.claim-share {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-top: 1rem;
  padding: 0.7rem 0.8rem;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-card);
  background: var(--c-surface-2);
}

.claim-share code {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.claim-next {
  margin-top: 1.5rem;
  padding-top: 1.1rem;
  border-top: 1px solid var(--c-border);
}

.claim-next h3 {
  margin: 0 0 0.5rem;
  font-size: var(--fs-sm);
}

.claim-next ul {
  margin: 0;
  padding-left: 1.1rem;
  color: var(--c-text-muted);
  font-size: var(--fs-sm);
  line-height: 1.6;
}

.claim-next a {
  color: var(--c-link);
}

.claim-footnote {
  margin: 1.6rem 0 0;
  color: var(--c-text-faint);
  font-size: var(--fs-2xs);
  text-align: center;
}

@media (max-width: 599px) {
  .claim-shell {
    width: min(100% - 1.2rem, 980px);
    padding-top: 1rem;
  }

  .claim-form {
    flex-direction: column;
    align-items: stretch;
  }

  .claim-account {
    flex-wrap: wrap;
  }

  .claim-account__preview {
    width: 100%;
  }

  .claim-themes {
    grid-template-columns: 1fr;
  }
}
</style>
